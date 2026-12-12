import { PgDialect } from "drizzle-orm/pg-core"

import { auditLogs } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))
function fixture(changes: Record<string, unknown> = {}) {
	const actor = {
		id: "staff",
		companyId: "company-a",
		homeCompanyId: "company-a",
		isAdmin: false,
		branchId: 3,
		role: "accountant",
		...changes,
	}
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	const record = {
		id: 5,
		companyId: "company-a",
		branchId: 3,
		status: "draft",
		recordOrigin: "system_issued",
		...{},
	}
	const conditions: unknown[] = []
	const query: any = {
		from: () => query,
		where: (condition: unknown) => {
			conditions.push(condition)
			return query
		},
		limit: async () => [record],
		orderBy: async () => [record],
	}
	const db = {
		select: jest.fn(() => query),
		execute: jest.fn(async (_query: unknown) => [{ id: 3 }]),
		transaction: jest.fn(),
		insert: jest.fn(),
		update: jest.fn(),
	}
	const archive = { ensurePostedInvoicePdf: jest.fn(), captureInvoice: jest.fn() }
	const payments = { createWithinTransaction: jest.fn() }
	const canonical = { postWithinTransaction: jest.fn() }
	const service = new SalesInvoiceOfficialReceiptService(
		canonical as never,
		payments as never,
		archive as never
	) as any
	service.db = db
	service.hydrateInvoices = jest.fn(async (rows: unknown[]) => rows)
	return { service, db, record, conditions, archive, payments, canonical }
}
it("binds unfiltered staff invoice lists to company and assigned branch in SQL", async () => {
	const f = fixture()
	await f.service.list({}, "staff")
	const query = new PgDialect().sqlToQuery(f.conditions[0] as never)
	expect(query.params).toEqual(["company-a", 3])
	expect(query.sql).toContain('"company_id"')
	expect(query.sql).toContain('"branch_id"')
})

it("summarizes issued buyer shares and access from one company and branch query", async () => {
	const f = fixture()
	f.db.execute.mockResolvedValueOnce([{ id: 3 }]).mockImplementationOnce(async () => [
		{ id: 91, invoiceId: "5", mode: "qr" },
		{ id: 92, invoiceId: "5", mode: "email" },
		{ id: 93, invoiceId: "5", mode: "legacy" },
		{ id: 94, invoiceId: "5", mode: "qr" },
		{ id: 95, invoiceId: "5", mode: "created" },
	])
	expect(await f.service.list({}, "staff")).toEqual([
		{ ...f.record, buyerAccessModes: ["email", "qr", "legacy"], buyerCreatedModes: ["link", "qr"] },
	])

	expect(f.db.execute).toHaveBeenCalledTimes(2)
	const query = new PgDialect().sqlToQuery(f.db.execute.mock.calls[1]![0] as never)
	expect(query.params).toEqual(["company-a", 3, "buyer-invoice-share-v1", '["5"]'])
	expect(query.sql).toContain("SELECT DISTINCT")
	expect(query.sql).toContain("a.new_values->>'accessMethod' = 'buyer-link'")
	expect(query.sql).toContain("a.action = 'read'")
})

it.each([
	"get",
	"preview",
	"getAuditedDetail",
	"getAuditedPreview",
	"post",
	"update",
	"createBuyerLink",
	"deliverBuyerCopy",
])("rejects another branch before %s hydration or side effects", async method => {
	const f = fixture()
	f.record.branchId = 4
	const operation =
		method === "update"
			? f.service.update({ id: 5, companyId: "company-a", branchId: 3 }, "staff")
			: f.service[method](5, "staff")
	await expect(operation).rejects.toMatchObject({ status: 404 })
	expect(f.service.hydrateInvoices).not.toHaveBeenCalled()
	expect(f.db.transaction).not.toHaveBeenCalled()
	expect(f.db.insert).not.toHaveBeenCalled()
	expect(f.archive.ensurePostedInvoicePdf).not.toHaveBeenCalled()
	expect(f.payments.createWithinTransaction).not.toHaveBeenCalled()
	expect(f.canonical.postWithinTransaction).not.toHaveBeenCalled()
})

it("audits a public detail read while the internal detail loader has no access event", async () => {
	const f = fixture()
	const auditValues = jest.fn(() => ({ returning: async () => [{ id: 14 }] }))
	f.db.insert.mockReturnValue({ values: auditValues })
	await expect(f.service.get(5, "staff")).resolves.toBe(f.record)
	expect(f.db.insert).not.toHaveBeenCalled()
	await expect(f.service.getAuditedDetail(5, "staff")).resolves.toBe(f.record)
	expect(f.db.insert).toHaveBeenCalledTimes(1)
	expect(f.db.insert).toHaveBeenCalledWith(auditLogs)
	expect(auditValues).toHaveBeenCalledWith(
		expect.objectContaining({
			companyId: "company-a",
			branchId: 3,
			userId: "staff",
			action: "read",
			entityId: "5",
			newValues: expect.objectContaining({ accessMethod: "invoice-detail", format: "json" }),
		})
	)
})

it("audits a served saved preview separately without logging its internal builder", async () => {
	const f = fixture()
	const preview = { document: "prepared" }
	const auditValues = jest.fn(() => ({ returning: async () => [{ id: 15 }] }))
	f.db.insert.mockReturnValue({ values: auditValues })
	f.service.buildInvoicePreview = jest.fn(async () => preview)
	await expect(f.service.preview(5, "staff")).resolves.toBe(preview)
	expect(f.db.insert).not.toHaveBeenCalled()
	await expect(f.service.getAuditedPreview(5, "staff")).resolves.toBe(preview)
	expect(auditValues).toHaveBeenCalledTimes(1)
	expect(auditValues).toHaveBeenCalledWith(
		expect.objectContaining({
			entityId: "5",
			newValues: expect.objectContaining({ accessMethod: "invoice-preview" }),
		})
	)
})

it.each(["getAuditedDetail", "getAuditedPreview"])(
	"does not return %s if the audit insert fails",
	async method => {
		const f = fixture()
		f.service.buildInvoicePreview = jest.fn(async () => ({ document: "prepared" }))
		f.db.insert.mockReturnValue({
			values: () => ({
				returning: async () => {
					throw new Error("audit unavailable")
				},
			}),
		})
		await expect(f.service[method](5, "staff")).rejects.toMatchObject({ status: 503 })
	}
)
it("rejects a forged branch on create before numbering, archive or journals", async () => {
	const f = fixture()
	await expect(
		f.service.create({ companyId: "company-a", branchId: 4, lineItems: [] }, {}, "staff")
	).rejects.toMatchObject({ status: 403 })
	expect(f.db.transaction).not.toHaveBeenCalled()
	expect(f.archive.captureInvoice).not.toHaveBeenCalled()
})
it("rejects another company even for its own-company administrator", async () => {
	const f = fixture({ isAdmin: true, branchId: null })
	f.record.companyId = "company-b"
	await expect(f.service.get(5, "staff")).rejects.toMatchObject({ status: 404 })
	expect(f.service.hydrateInvoices).not.toHaveBeenCalled()
})
it("lets admin All access an owned existing record but a selected branch narrows access", async () => {
	const all = fixture({ isAdmin: true, branchId: null, workspaceBranchId: null })
	all.record.branchId = 4
	await expect(all.service.get(5, "staff")).resolves.toMatchObject({ branchId: 4 })
	const selected = fixture({ isAdmin: true, branchId: null, workspaceBranchId: 3 })
	selected.record.branchId = 4
	await expect(selected.service.get(5, "staff")).rejects.toMatchObject({ status: 404 })
})
it("requires concrete issuing branch for admin creation from All", async () => {
	const f = fixture({ isAdmin: true, branchId: null, workspaceBranchId: null })
	await expect(
		f.service.create({ companyId: "company-a", lineItems: [] }, {}, "staff")
	).rejects.toThrow(/Select an issuing branch/)
	expect(f.db.transaction).not.toHaveBeenCalled()
})

it.each([
	{ branchId: 4, documentType: "sales_invoice" },
	{ branchId: 3, documentType: "service_invoice" },
])("keeps a numbered draft in its originating branch and document series", async target => {
	const f = fixture({ isAdmin: true, branchId: null, workspaceBranchId: null })
	const auditValues = jest.fn(() => ({ returning: async () => [{ id: 16 }] }))
	f.db.insert.mockReturnValue({ values: auditValues })
	Object.assign(f.record, { invoiceNo: "BR3-000012", documentType: "sales_invoice" })
	f.db.execute.mockResolvedValue([{ id: target.branchId }])
	f.service.assertCompany = jest.fn()
	f.service.assertCreateUpdatePreconditions = jest.fn()
	f.service.invoiceDateMetadata = jest.fn(() => {
		throw new Error("A scope-changing edit reached the invoice update path.")
	})
	f.db.transaction.mockImplementation(async work =>
		work({
			select: () => ({
				from: () => ({
					where: () => ({
						limit: () => ({
							for: async () => [f.record],
						}),
					}),
				}),
			}),
			update: f.db.update,
		})
	)
	await expect(
		f.service.update({ id: 5, companyId: "company-a", ...target }, "staff")
	).rejects.toThrow(/numbered draft.*branch and invoice type/i)
	expect(f.db.update).not.toHaveBeenCalled()
	expect(auditValues).toHaveBeenCalledWith(
		expect.objectContaining({
			companyId: "company-a",
			branchId: 3,
			entityId: "5",
			newValues: expect.objectContaining({
				validationScope: "local-invoice-update",
				validationResult: "rejected",
			}),
		})
	)
})

it("bounds unsaved PDF preparation to the assigned or selected issuing branch", async () => {
	const f = fixture()
	await expect(f.service.assertDraftBranchAccess("company-a", "4", "staff")).rejects.toMatchObject({
		status: 403,
	})
	await expect(f.service.assertDraftBranchAccess("company-a", "3", "staff")).resolves.toBe(3)
	await expect(f.service.assertDraftBranchAccess("company-b", "3", "staff")).rejects.toMatchObject({
		status: 404,
	})
})
