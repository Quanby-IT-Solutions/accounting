import { SuppliersService } from "./suppliers.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({ suppliers: { id: "id", name: "name" } }))
jest.mock("drizzle-orm", () => ({
	eq: (field: string, value: unknown) => ({ field, value }),
	asc: (field: unknown) => field,
}))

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
	Object.assign(service, {
		db: {
			select: () => ({
				from: () => ({
					orderBy: async () => rows.map(snapshot),
					where: ({ value }: { value: unknown }) => ({
						limit: async () => rows.filter(row => row.id === value).map(snapshot),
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
					where: ({ value }: { value: unknown }) => ({
						returning: async () => {
							const row = rows.find(item => item.id === value)
							if (!row) return []
							for (const [key, value] of Object.entries(values)) {
								if (value !== undefined) row[key] = value
							}
							return [snapshot(row)]
						},
					}),
				}),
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
		const created = await service.create(details)
		expect(await service.findOne(created.id)).toMatchObject(details)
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
		await service.update(created.id, updated)
		expect(await service.findAll()).toEqual([expect.objectContaining(updated)])
	})

	it.each(["Active", "Inactive", "Blacklisted"])(
		"preserves %s and keeps purchase availability synchronized",
		async status => {
			const { service, rows } = fixture()
			const created = await service.create({ ...details, status })
			expect((await service.findOne(created.id)).status).toBe(status)
			expect(rows[0]?.isActive).toBe(status === "Active")
			await service.update(created.id, { status: "Blacklisted" })
			expect((await service.findOne(created.id)).status).toBe("Blacklisted")
			expect(rows[0]?.isActive).toBe(false)
		}
	)

	it.each([null, "", "   "])("explicit %p clears optional fields permanently", async value => {
		const { service, rows } = fixture()
		const created = await service.create(details)
		await service.update(created.id, {
			tin: value,
			address: value,
			philgepsNo: value,
			contactPerson: value,
			category: value,
			notes: value,
			email: value,
			contactNo: value,
		})
		for (const field of optionalFields) expect(rows[0]?.[field]).toBeNull()
		const record = await service.findOne(created.id)
		expect(record.contactNo).toBeNull()
		expect(record.philgepsNo).toBeNull()
		expect(record.notes).toBeNull()
	})

	it("preserves omitted values when updating only the name", async () => {
		const { service, rows } = fixture()
		const created = await service.create(details)
		const before = { ...rows[0] }
		await service.update(created.id, { name: "New name" })
		for (const field of [...optionalFields, "status", "isActive"])
			expect(rows[0]?.[field]).toEqual(before[field])
	})

	it("preserves legacy boolean statuses and supports category and blacklist filters", async () => {
		const { service } = fixture([
			{ id: 1, name: "Legacy active", status: null, isActive: true },
			{ id: 2, name: "Legacy inactive", status: null, isActive: false },
			{ id: 3, name: "Blacklisted", status: "Blacklisted", isActive: false, category: "Other" },
		])
		expect((await service.findAll()).map(record => record.status)).toEqual([
			"Active",
			"Inactive",
			"Blacklisted",
		])
		expect(
			(await service.findAll({ status: "Blacklisted", category: "Other" })).map(row => row.id)
		).toEqual([3])
	})
})
