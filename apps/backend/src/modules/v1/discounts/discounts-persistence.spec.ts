import { salesDiscounts, salesInvoices } from "@repo/db/schema"

import { DiscountsService } from "./discounts.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/schema", () => ({
	salesInvoices: { id: "invoiceId" },
	salesDiscounts: { id: "discountId", salesInvoiceId: "invoiceId", reversalOfId: "reversalOfId" },
	customers: { id: "customerId", name: "name" },
}))
jest.mock("drizzle-orm", () => ({
	eq: (field: string, value: unknown) => ({ field, value }),
	inArray: (field: string, value: unknown[]) => ({ field, value }),
	and: (...conditions: unknown[]) => conditions,
	desc: (field: unknown) => field,
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/sales-controls/sales-control-posting.rules", () => ({
	buildDiscountPostingLines: jest.fn(),
}))

function fixture() {
	const invoice = {
		id: 10,
		companyId: "company-1",
		branchId: null,
		customerId: null,
		cashierId: "cashier-1",
		status: "draft",
		grossAmount: "10000",
		transactionNo: "INV-10",
		receiptNo: null,
	}
	const rows: Record<string, any>[] = []
	const service: any = Object.create(DiscountsService.prototype)
	service.getInvoice = jest.fn(async () => ({ ...invoice }))
	service.getDiscountConfig = jest.fn(async () => null)
	service.getDiscountRow = jest.fn(async (id: number) => ({ ...rows.find(row => row.id === id) }))
	service.withTransaction = jest.fn(async (callback: any) => service.db.transaction(callback))
	service.documentArchive = { captureInvoice: jest.fn() }
	service.writeAudit = jest.fn()
	service.db = {
		select: () => {
			let table: unknown
			let condition: { field: string; value: unknown } | undefined
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: (value: any) => {
					condition = value
					return query
				},
				limit: () => query,
				for: () => query,
				then: (resolve: (value: unknown[]) => unknown) =>
					Promise.resolve(
						table === salesInvoices
							? [{ ...invoice }]
							: table === salesDiscounts && condition?.field === "reversalOfId"
								? rows.filter(row => row.reversalOfId === condition?.value).map(row => ({ ...row }))
								: []
					).then(resolve),
			}
			return query
		},
		insert: () => ({
			values: (values: Record<string, unknown>) => ({
				returning: async () => {
					const row = { id: rows.length + 1, ...values }
					rows.push(row)
					return [{ ...row }]
				},
			}),
		}),
		update: jest.fn(() => ({
			set: (values: Record<string, unknown>) => ({
				where: ({ value }: { value: number }) => {
					const row = rows.find(row => row.id === value)
					if (row)
						for (const [key, entry] of Object.entries(values))
							if (entry !== undefined) row[key] = entry
					return { returning: async () => (row ? [{ ...row }] : []) }
				},
			}),
		})),
	}
	service.db.transaction = jest.fn(async (callback: any) => {
		const before = structuredClone(rows)
		try {
			return await callback(service.db)
		} catch (error) {
			rows.splice(0, rows.length, ...before)
			throw error
		}
	})
	return { service: service as DiscountsService, internal: service, rows, invoice }
}

const details = {
	salesInvoiceId: 10,
	discountType: "senior_citizen" as const,
	rate: "0.2",
	amount: "1500",
	beneficiaryName: "Original beneficiary",
	beneficiaryIdNo: "OSCA-123",
	referenceNo: "APPROVAL-456",
	beneficiaryEvidence: "Original evidence",
	discountBasis: "Original basis",
	notes: "Original notes",
}

describe("discount record persistence", () => {
	it("rolls back approval metadata when its invoice capture cannot be saved", async () => {
		const { service, internal, rows } = fixture()
		const discount = await service.create(details)
		internal.resolveApproverId = jest.fn(async () => "approver")
		internal.recalculateInvoiceTotals = jest.fn()
		internal.documentArchive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(service.approve({ id: discount.id, approvedById: "approver" })).rejects.toThrow(
			"capture unavailable"
		)
		expect(rows[0]!.approvedById).toBeNull()
	})

	it("rolls back a reversal source row when its capture fails and archives only one successful reversal", async () => {
		const { service, internal, rows } = fixture()
		const discount = await service.create(details)
		rows[0]!.approvedById = "approver"
		internal.resolveApproverId = jest.fn(async () => "approver")
		internal.recalculateInvoiceTotals = jest.fn()
		internal.documentArchive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(service.reverse({ id: discount.id, reversedById: "approver" })).rejects.toThrow(
			"capture unavailable"
		)
		expect(rows).toHaveLength(1)
		const reversed = await service.reverse({ id: discount.id, reversedById: "approver" })
		const retried = await service.reverse({ id: discount.id, reversedById: "approver" })
		expect(retried.id).toBe(reversed.id)
		expect(rows).toHaveLength(2)
		expect(internal.documentArchive.captureInvoice).toHaveBeenCalledTimes(2)
	})

	it("rolls back a newly approved discount source if invoice document capture fails", async () => {
		const { service, internal, rows } = fixture()
		internal.resolveApproverId = jest.fn(async () => "approver-1")
		internal.requiresApproval = jest.fn(() => false)
		internal.recalculateInvoiceTotals = jest.fn()
		internal.documentArchive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(service.create(details)).rejects.toThrow("capture unavailable")
		expect(rows).toHaveLength(0)
		expect(internal.documentArchive.captureInvoice).toHaveBeenCalledWith(
			internal.db,
			10,
			"discount_updated",
			"approver-1"
		)
	})

	it("retains notes, evidence, and independent beneficiary and approval numbers on create/read", async () => {
		const { service } = fixture()
		const created = await service.create(details)
		expect(created.beneficiaryIdNo).toBe("OSCA-123")
		expect(created.referenceNo).toBe("APPROVAL-456")
		expect(created.notes).toBe("Original notes")
		expect(await service.get(created.id)).toMatchObject({
			beneficiaryName: details.beneficiaryName,
			beneficiaryEvidence: details.beneficiaryEvidence,
			discountBasis: details.discountBasis,
			notes: details.notes,
		})
	})

	it("edits every mutable field and returns the saved values on a new read", async () => {
		const { service } = fixture()
		const created = await service.create(details)
		const update = {
			rate: "0.15",
			amount: "1200",
			beneficiaryName: "Updated beneficiary",
			beneficiaryIdNo: "OSCA-NEW",
			referenceNo: "APPROVAL-NEW",
			beneficiaryEvidence: "New evidence",
			discountBasis: "New basis",
			notes: "Updated notes",
		}
		await service.update({ id: created.id, ...update })
		expect(await service.get(created.id)).toMatchObject({
			...update,
			rate: "0.1500",
			amount: "1200.00",
		})
	})

	it("clears optional fields while retaining the required beneficiary ID", async () => {
		const { service } = fixture()
		const created = await service.create(details)
		await service.update({
			id: created.id,
			beneficiaryName: "",
			referenceNo: "",
			beneficiaryEvidence: " ",
			discountBasis: "",
			notes: "",
		})
		expect(await service.get(created.id)).toMatchObject({
			beneficiaryName: null,
			referenceNo: null,
			beneficiaryEvidence: null,
			discountBasis: null,
			notes: null,
			beneficiaryIdNo: details.beneficiaryIdNo,
		})
	})

	it("preserves omitted metadata when updating only an amount", async () => {
		const { service } = fixture()
		const created = await service.create(details)
		await service.update({ id: created.id, amount: "1100" })
		expect(await service.get(created.id)).toMatchObject({
			beneficiaryName: details.beneficiaryName,
			beneficiaryIdNo: details.beneficiaryIdNo,
			referenceNo: details.referenceNo,
			beneficiaryEvidence: details.beneficiaryEvidence,
			discountBasis: details.discountBasis,
			notes: details.notes,
		})
	})

	it("changing a beneficiary ID does not overwrite it with an older approval reference", async () => {
		const { service } = fixture()
		const created = await service.create(details)
		await service.update({
			id: created.id,
			beneficiaryIdNo: "OSCA-UPDATED",
			referenceNo: details.referenceNo,
		})
		expect(await service.get(created.id)).toMatchObject({
			beneficiaryIdNo: "OSCA-UPDATED",
			referenceNo: details.referenceNo,
		})
	})

	it("keeps the legacy reference view until explicitly cleared without changing original IDs", async () => {
		const { service, rows } = fixture()
		const created = await service.create(details)
		rows[0]!.referenceNo = null
		expect((await service.get(created.id)).referenceNo).toBe(details.beneficiaryIdNo)
		await service.update({ id: created.id, referenceNo: "" })
		expect((await service.get(created.id)).referenceNo).toBeNull()
		expect(rows[0]!.beneficiaryIdNo).toBe(details.beneficiaryIdNo)
	})

	it("still rejects clearing the statutory beneficiary ID even with an approval reference", async () => {
		const { service, internal } = fixture()
		const created = await service.create(details)
		await expect(
			service.update({ id: created.id, beneficiaryIdNo: "", referenceNo: "APPROVAL" })
		).rejects.toThrow("Qualified discounts require beneficiary ID/reference number")
		expect(internal.db.update).not.toHaveBeenCalled()
	})

	it("still rejects create with an approval reference but no statutory beneficiary ID", async () => {
		const { service, rows } = fixture()
		await expect(service.create({ ...details, beneficiaryIdNo: "" })).rejects.toThrow(
			"Qualified discounts"
		)
		expect(rows).toHaveLength(0)
	})

	it.each(["applied", "posted"])("keeps %s discounts locked against direct edits", async state => {
		const { service, internal, rows, invoice } = fixture()
		const created = await service.create(details)
		if (state === "applied") rows[0]!.approvedById = "approver-1"
		else invoice.status = "posted"
		await expect(service.update({ id: created.id, notes: "Cannot replace" })).rejects.toThrow(
			"locked from direct edit"
		)
		expect(internal.db.update).not.toHaveBeenCalled()
		expect(rows[0]!.notes).toBe(details.notes)
	})
})
