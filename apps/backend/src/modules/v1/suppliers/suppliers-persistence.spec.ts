import { requireCompanyActor } from "@/common/security/actor-policy"

import { SuppliersService } from "./suppliers.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({
	suppliers: { id: "id", name: "name", companyId: "companyId" },
}))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("drizzle-orm", () => ({
	eq: (field: string, value: unknown) => ({ field, value }),
	asc: (field: unknown) => field,
	and: (...all: unknown[]) => ({ all }),
}))

const actorId = "company-a-user"
type Condition = { field: string; value: unknown } | { all: Condition[] }

beforeEach(() => {
	jest.mocked(requireCompanyActor).mockImplementation(async id => {
		if (!id || id === "unassigned") throw new Error("A company assignment is required")
		return {
			id,
			companyId: id === "company-b-user" ? "company-b" : "company-a",
		} as Awaited<ReturnType<typeof requireCompanyActor>>
	})
})

const optionalFields = [
	"tin",
	"address",
	"philgepsNo",
	"contactPerson",
	"category",
	"notes",
	"email",
	"phone",
] as const

function fixture(initial: Record<string, unknown>[] = []) {
	const rows = initial.map(row => ({ ...row }))
	const service = Object.create(SuppliersService.prototype) as SuppliersService
	const snapshot = (row: Record<string, unknown>) => ({ ...row })
	const matches = (row: Record<string, unknown>, condition: Condition): boolean =>
		"all" in condition
			? condition.all.every(item => matches(row, item))
			: row[condition.field] === condition.value
	Object.assign(service, {
		db: {
			select: () => ({
				from: () => ({
					where: (condition: Condition) => ({
						orderBy: async () => rows.filter(row => matches(row, condition)).map(snapshot),
						limit: async () => rows.filter(row => matches(row, condition)).map(snapshot),
					}),
				}),
			}),
			insert: () => ({
				values: (values: Record<string, unknown>) => ({
					returning: async () => {
						const row = { id: rows.length + 1, createdAt: new Date(), ...values }
						rows.push(row)
						return [snapshot(row)]
					},
				}),
			}),
			update: () => ({
				set: (values: Record<string, unknown>) => ({
					where: (condition: Condition) => ({
						returning: async () => {
							const row = rows.find(item => matches(item, condition))
							if (!row) return []
							for (const [key, value] of Object.entries(values)) {
								if (value !== undefined) row[key] = value
							}
							return [snapshot(row)]
						},
					}),
				}),
			}),
			delete: () => ({
				where: async (condition: Condition) => {
					const index = rows.findIndex(row => matches(row, condition))
					if (index >= 0) rows.splice(index, 1)
				},
			}),
		},
	})
	return { service, rows }
}

const details = {
	name: "Supplier One",
	tin: "123-456-789",
	philgepsNo: "PHILGEPS-1",
	address: "First address",
	contactPerson: "Contact One",
	contactNo: "09123456789",
	email: "supplier@example.test",
	category: "Office Supplies",
	status: "Active",
	notes: "Original notes",
}

describe("supplier directory persistence", () => {
	it("round-trips every editable field through create, update, and a new read", async () => {
		const { service } = fixture()
		const created = await service.create(details, actorId)
		expect(await service.findOne(created.id, actorId)).toMatchObject(details)
		const updated = {
			name: "Renamed supplier",
			tin: "987-654-321",
			philgepsNo: "PHILGEPS-2",
			address: "Second address",
			contactPerson: "Contact Two",
			contactNo: "09987654321",
			email: "updated@example.test",
			category: "Other",
			status: "Blacklisted",
			notes: "Updated notes",
		}
		await service.update(created.id, updated, actorId)
		expect(await service.findAll({}, actorId)).toEqual([expect.objectContaining(updated)])
	})

	it.each(["Active", "Inactive", "Blacklisted"])(
		"preserves %s and keeps purchase availability synchronized",
		async status => {
			const { service, rows } = fixture()
			const created = await service.create({ ...details, status }, actorId)
			expect((await service.findOne(created.id, actorId)).status).toBe(status)
			expect(rows[0]?.isActive).toBe(status === "Active")
			await service.update(created.id, { status: "Blacklisted" }, actorId)
			expect((await service.findOne(created.id, actorId)).status).toBe("Blacklisted")
			expect(rows[0]?.isActive).toBe(false)
		}
	)

	it.each([null, "", "   "])("explicit %p clears optional fields permanently", async value => {
		const { service, rows } = fixture()
		const created = await service.create(details, actorId)
		await service.update(
			created.id,
			{
				tin: value,
				address: value,
				philgepsNo: value,
				contactPerson: value,
				category: value,
				notes: value,
				email: value,
				contactNo: value,
			},
			actorId
		)
		for (const field of optionalFields) expect(rows[0]?.[field]).toBeNull()
		const record = await service.findOne(created.id, actorId)
		expect(record.contactNo).toBeNull()
		expect(record.philgepsNo).toBeNull()
		expect(record.notes).toBeNull()
	})

	it("preserves omitted values when updating only the name", async () => {
		const { service, rows } = fixture()
		const created = await service.create(details, actorId)
		const before = { ...rows[0] }
		await service.update(created.id, { name: "New name" }, actorId)
		for (const field of [...optionalFields, "status", "isActive"])
			expect(rows[0]?.[field]).toEqual(before[field])
	})

	it("preserves legacy boolean statuses and supports category and blacklist filters", async () => {
		const { service } = fixture([
			{ id: 1, companyId: "company-a", name: "Legacy active", status: null, isActive: true },
			{ id: 2, companyId: "company-a", name: "Legacy inactive", status: null, isActive: false },
			{
				id: 3,
				companyId: "company-a",
				name: "Blacklisted",
				status: "Blacklisted",
				isActive: false,
				category: "Other",
			},
		])
		expect((await service.findAll({}, actorId)).map(record => record.status)).toEqual([
			"Active",
			"Inactive",
			"Blacklisted",
		])
		expect(
			(await service.findAll({ status: "Blacklisted", category: "Other" }, actorId)).map(
				row => row.id
			)
		).toEqual([3])
	})

	it("lists only company-owned suppliers, excluding foreign and unowned legacy rows", async () => {
		const { service } = fixture([
			{ id: 1, companyId: "company-a", ...details },
			{ id: 2, companyId: "company-b", ...details },
			{ id: 3, companyId: null, ...details },
		])
		expect((await service.findAll({}, actorId)).map(row => row.id)).toEqual([1])
		expect((await service.findAll({}, "company-b-user")).map(row => row.id)).toEqual([2])
	})

	it.each(["company-b", null])(
		"rejects reads, edits and deletion of %p suppliers",
		async companyId => {
			const { service, rows } = fixture([{ id: 1, companyId, ...details }])
			await expect(service.findOne(1, actorId)).rejects.toThrow("not found")
			await expect(service.update(1, { name: "Changed" }, actorId)).rejects.toThrow("not found")
			await expect(service.remove(1, actorId)).rejects.toThrow("not found")
			expect(rows).toEqual([{ id: 1, companyId, ...details }])
		}
	)

	it("assigns a new supplier to the verified actor company and deletes only its own record", async () => {
		const { service, rows } = fixture()
		const created = await service.create(
			{ ...details, companyId: "company-b" } as typeof details,
			actorId
		)
		expect(rows[0]?.companyId).toBe("company-a")
		await service.remove(created.id, actorId)
		expect(rows).toEqual([])
	})

	it("rejects an actor without company assignment before reading supplier records", async () => {
		const { service } = fixture()
		await expect(service.findAll({}, "unassigned")).rejects.toThrow("company assignment")
		await expect(service.create(details, "unassigned")).rejects.toThrow("company assignment")
	})

	it("searches PhilGEPS registration numbers", async () => {
		const { service } = fixture([{ id: 1, companyId: "company-a", ...details }])
		expect((await service.findAll({ search: "philgeps-1" }, actorId)).map(row => row.id)).toEqual([
			1,
		])
	})
})
