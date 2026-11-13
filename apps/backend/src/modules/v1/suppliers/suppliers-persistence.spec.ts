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
	"taxpayerClassification",
	"vatRegistration",
	"atc",
	"taxTypeCode",
] as const

function fixture(initial: Record<string, unknown>[] = []) {
	const rows = initial.map(row => ({ ...row }))
	const service = Object.create(SuppliersService.prototype) as SuppliersService
	let updateFailure: Error | null = null
	const storage = {
		uploadFile: jest.fn().mockResolvedValue({
			key: "companies/company-a/supplier-documents/11111111-1111-4111-8111-111111111111.pdf",
		}),
		deleteFile: jest.fn().mockResolvedValue(undefined),
	}
	const logger = { warn: jest.fn() }
	const snapshot = (row: Record<string, unknown>) => ({ ...row })
	const matches = (row: Record<string, unknown>, condition: Condition): boolean =>
		"all" in condition
			? condition.all.every(item => matches(row, item))
			: row[condition.field] === condition.value
	Object.assign(service, {
		storage,
		logger,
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
							if (updateFailure) throw updateFailure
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
	return {
		service,
		rows,
		storage,
		logger,
		failUpdates(error: Error) {
			updateFailure = error
		},
	}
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
	taxpayerClassification: "Non-individual",
	vatRegistration: "NON-VAT",
	atc: ["WI010"],
	taxTypeCode: "PT",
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
			taxpayerClassification: "Individual",
			vatRegistration: "VAT",
			atc: ["WI020"],
			taxTypeCode: "VT",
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
				taxpayerClassification: value,
				vatRegistration: value,
				atc: [],
				taxTypeCode: value,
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

it("trims supplier names and refuses blank names on both create and edit", async () => {
	const { service, rows } = fixture()
	const created = await service.create({ ...details, name: "  Supplier  " }, actorId)
	expect(created.name).toBe("Supplier")
	await service.update(created.id, { name: "  Renamed  " }, actorId)
	expect((await service.findOne(created.id, actorId)).name).toBe("Renamed")
	await expect(service.create({ name: "   " }, actorId)).rejects.toThrow(
		"Supplier name is required"
	)
	await expect(service.update(created.id, { name: "   " }, actorId)).rejects.toThrow(
		"Supplier name is required"
	)
	expect(rows).toHaveLength(1)
})

it("allocates distinct supplier numbers for creates within the same millisecond", async () => {
	const { service, rows } = fixture()
	const clock = jest.spyOn(Date, "now").mockReturnValue(1234)
	try {
		await Promise.all([service.create(details, actorId), service.create(details, actorId)])
		expect(new Set(rows.map(row => row.supplierNo)).size).toBe(2)
		for (const row of rows) expect(row.supplierNo).toMatch(/^SUP-[a-f0-9-]{36}$/)
	} finally {
		clock.mockRestore()
	}
})

const oldCertificate = {
	bir2303Key: "companies/company-a/supplier-documents/22222222-2222-4222-8222-222222222222.pdf",
	bir2303FileName: "original-cor.pdf",
	bir2303MimeType: "application/pdf",
}
function uploadFile(
	buffer = Buffer.from("%PDF-1.4 certificate of registration"),
	mimetype = "application/pdf"
) {
	return {
		originalname: "replacement-2303.pdf",
		buffer,
		size: buffer.length,
		mimetype,
	} as Express.Multer.File
}

describe("supplier certificate uploads", () => {
	it("persists a validated PDF certificate and stable authenticated read URL", async () => {
		const { service, storage } = fixture([
			{ id: 1, companyId: "company-a", ...details, ...oldCertificate },
		])
		const file = uploadFile()
		const uploaded = await service.uploadBir2303(1, file, actorId)
		expect(storage.uploadFile).toHaveBeenCalledWith(file, "companies/company-a/supplier-documents")
		expect(uploaded).toMatchObject({
			bir2303Key: (await storage.uploadFile.mock.results[0]!.value).key,
			bir2303FileName: file.originalname,
			bir2303MimeType: "application/pdf",
		})
		expect(uploaded.bir2303Url).toBe(`/upload/file?key=${encodeURIComponent(uploaded.bir2303Key!)}`)
		expect(await service.findOne(1, actorId)).toMatchObject(uploaded)
		expect(storage.deleteFile).not.toHaveBeenCalled()
	})
	it.each([
		undefined,
		uploadFile(Buffer.from("<html>not a PDF</html>")),
		uploadFile(Buffer.from("%PDF-1.4 /OpenAction /JavaScript 1 0 R")),
		uploadFile(Buffer.from("%PDF-1.4"), "image/png"),
		uploadFile(Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]), "image/tiff"),
		{ ...uploadFile(), size: 1 },
		{ ...uploadFile(), buffer: Buffer.alloc(5 * 1024 * 1024 + 1), size: 5 * 1024 * 1024 + 1 },
	])(
		"rejects missing or invalid certificate bytes without replacing the saved certificate",
		async invalid => {
			const { service, rows, storage } = fixture([
				{ id: 1, companyId: "company-a", ...details, ...oldCertificate },
			])
			const before = structuredClone(rows)
			await expect(
				service.uploadBir2303(1, invalid as Express.Multer.File | undefined, actorId)
			).rejects.toThrow()
			expect(storage.uploadFile).not.toHaveBeenCalled()
			expect(rows).toEqual(before)
		}
	)
	it("checks company ownership before accepting any file", async () => {
		const { service, storage } = fixture([{ id: 1, companyId: "company-b", ...details }])
		await expect(service.uploadBir2303(1, uploadFile(), actorId)).rejects.toThrow("not found")
		expect(storage.uploadFile).not.toHaveBeenCalled()
	})
	it("retains the previous certificate on storage failure", async () => {
		const { service, rows, storage } = fixture([
			{ id: 1, companyId: "company-a", ...details, ...oldCertificate },
		])
		storage.uploadFile.mockRejectedValueOnce(new Error("storage unavailable"))
		await expect(service.uploadBir2303(1, uploadFile(), actorId)).rejects.toThrow(
			"storage unavailable"
		)
		expect(rows[0]).toMatchObject(oldCertificate)
		expect(storage.deleteFile).not.toHaveBeenCalled()
	})
	it.each([false, true])(
		"cleans up only the new orphan if metadata persistence fails (cleanup failure: %s)",
		async cleanupFails => {
			const { service, rows, storage, failUpdates, logger } = fixture([
				{ id: 1, companyId: "company-a", ...details, ...oldCertificate },
			])
			failUpdates(new Error("database unavailable"))
			if (cleanupFails) storage.deleteFile.mockRejectedValueOnce(new Error("cleanup unavailable"))
			await expect(service.uploadBir2303(1, uploadFile(), actorId)).rejects.toThrow(
				"database unavailable"
			)
			expect(rows[0]).toMatchObject(oldCertificate)
			expect(storage.deleteFile).toHaveBeenCalledWith(
				"companies/company-a/supplier-documents/11111111-1111-4111-8111-111111111111.pdf"
			)
			expect(storage.deleteFile).not.toHaveBeenCalledWith(oldCertificate.bir2303Key)
			if (cleanupFails) expect(logger.warn).toHaveBeenCalled()
		}
	)
})
