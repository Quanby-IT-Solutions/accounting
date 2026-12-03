import { PgDialect } from "drizzle-orm/pg-core"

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
		execute: jest.fn(async () => [{ id: 3 }]),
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
it.each(["get", "preview", "post", "update", "createBuyerLink", "deliverBuyerCopy"])(
	"rejects another branch before %s hydration or side effects",
	async method => {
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
