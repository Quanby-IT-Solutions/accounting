import { ConflictException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import * as companyBranchScope from "@/common/security/company-branch-scope"
import {
	assertOfflineFinalIssuanceAllowed,
	assertPaperInvoiceRecoveryAllowed,
	OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE,
	PAPER_RECOVERY_GATE_MESSAGE,
} from "@/modules/v1/sales-controls/paper-recovery-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Paper recovery tests must never connect to a database")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({ buildInvoicePdfHtml: jest.fn(async () => "existing frozen paper copy") }),
	{ virtual: true }
)

// The real lookup reads the users table; these tests supply the signed-in company user instead.
beforeEach(() => {
	jest.spyOn(companyBranchScope, "requireCompanyBranchScope").mockImplementation(
		async (actorId, options) =>
			({
				companyId: "company-a",
				branchId: options?.requireConcrete ? 3 : null,
				actor: { id: actorId, companyId: "company-a", role: "accountant" },
			}) as never
	)
})

const input = {
	companyId: "company-a",
	customerId: 1,
	documentType: "sales_invoice",
	salesType: "cash",
	transactionDate: "2026-11-28",
	lineItems: [
		{ description: "Manually entered service", unit: "EA", quantity: "1", unitPrice: "100.00" },
	],
} as const

function fixture() {
	const invoice = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		invoiceNo: "PAPER-000005",
		receiptNo: "PAPER-000005",
		transactionDate: new Date("2026-11-28T00:00:00Z"),
		recordOrigin: "system_issued",
		status: "draft",
		postingStatus: "not_posted",
		paymentStatus: "unpaid",
		canonicalJournalEntryId: null as number | null,
		manualSerial: "PAPER-000005" as string | null,
	}
	const metadata = {
		manualSerial: "PAPER-000005" as string | null,
		offlineBlockId: null as string | null,
		downtimeReason: "Power interruption",
	}
	const writes = { update: jest.fn(), insert: jest.fn(), delete: jest.fn() }
	const tx = {
		...writes,
		execute: jest.fn(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
			const statement = new PgDialect().sqlToQuery(query)
			expect(statement.sql).toContain("SELECT to_jsonb(invoice)")
			return { rows: [metadata] }
		}),
		select: jest.fn(() => {
			const query = {
				from: () => query,
				where: () => query,
				limit: () => query,
				for: jest.fn(async () => [invoice]),
			}
			return query
		}),
	}
	const transaction = jest.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx))
	const archive = {
		captureInvoice: jest.fn(),
		ensurePostedInvoicePdf: jest.fn(),
	}
	const canonical = { postWithinTransaction: jest.fn() }
	const payments = { createWithinTransaction: jest.fn() }
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	Object.assign(service, {
		db: { transaction, ...writes },
		canonicalPosting: canonical,
		payments,
		documentArchive: archive,
		email: { sendBuyerDocument: jest.fn() },
		assertCompany: jest.fn(),
		assertHistoricalActor: jest.fn(),
		assertCreateUpdatePreconditions: jest.fn(),
		assertInvoiceScope: jest.fn(),
		assertPostingPreconditions: jest.fn(),
		computeTotals: jest.fn(),
		issueBranchSeriesNumber: jest.fn(),
		getInvoiceRow: jest.fn(async () => ({ ...invoice })),
		get: jest.fn(async () => ({ ...invoice })),
		recordBuyerDelivery: jest.fn(),
	})
	return { service, invoice, metadata, tx, transaction, archive, canonical, payments, writes }
}

function assertNoFinancialWrites(f: ReturnType<typeof fixture>) {
	for (const write of Object.values(f.writes)) expect(write).not.toHaveBeenCalled()
	expect(f.service.issueBranchSeriesNumber).not.toHaveBeenCalled()
	expect(f.canonical.postWithinTransaction).not.toHaveBeenCalled()
	expect(f.payments.createWithinTransaction).not.toHaveBeenCalled()
	expect(f.archive.captureInvoice).not.toHaveBeenCalled()
}

it("hard-closes both policy decisions without environment or request overrides", () => {
	expect(() => assertPaperInvoiceRecoveryAllowed()).toThrow(ConflictException)
	expect(() => assertPaperInvoiceRecoveryAllowed()).toThrow(PAPER_RECOVERY_GATE_MESSAGE)
	expect(() => assertOfflineFinalIssuanceAllowed()).toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
})

it.each([{}, { draftOnly: true }])(
	"blocks new paper records before numbering or a financial transaction: %j",
	async options => {
		const f = fixture()
		await expect(
			f.service.create({ ...input, manualSerial: "PAPER-000005" }, options, "actor")
		).rejects.toThrow(PAPER_RECOVERY_GATE_MESSAGE)
		expect(f.transaction).not.toHaveBeenCalled()
		expect(f.service.assertCreateUpdatePreconditions).not.toHaveBeenCalled()
		assertNoFinancialWrites(f)
	}
)

it("blocks direct reserved-number final issuance before claiming its block", async () => {
	const f = fixture()
	await expect(
		f.service.create({ ...input, reservedOfficialNumber: 5, deviceId: "device" }, {}, "actor")
	).rejects.toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
	expect(f.transaction).not.toHaveBeenCalled()
	assertNoFinancialWrites(f)
})

it("blocks an incoming paper serial on an electronic draft before any writes", async () => {
	const f = fixture()
	f.invoice.manualSerial = null
	await expect(
		f.service.update({ ...input, id: 5, manualSerial: "PAPER-000005" }, "actor")
	).rejects.toThrow(PAPER_RECOVERY_GATE_MESSAGE)
	expect(f.transaction).not.toHaveBeenCalled()
	assertNoFinancialWrites(f)
})

it.each([undefined, ""])(
	"cannot wash stored paper identity by sending manualSerial=%s on update",
	async manualSerial => {
		const f = fixture()
		const original = structuredClone(f.invoice)
		await expect(f.service.update({ ...input, id: 5, manualSerial }, "actor")).rejects.toThrow(
			PAPER_RECOVERY_GATE_MESSAGE
		)
		expect(f.transaction).toHaveBeenCalledTimes(1)
		expect(f.tx.execute).toHaveBeenCalledTimes(1)
		expect(f.service.computeTotals).not.toHaveBeenCalled()
		expect(f.invoice).toEqual(original)
		expect(f.metadata.manualSerial).toBe("PAPER-000005")
		assertNoFinancialWrites(f)
	}
)

it("blocks a saved paper draft before posting preconditions, numbering, archive or journals", async () => {
	const f = fixture()
	const original = structuredClone(f.invoice)
	await expect(f.service.post(5, "actor")).rejects.toThrow(PAPER_RECOVERY_GATE_MESSAGE)
	expect(f.service.assertPostingPreconditions).not.toHaveBeenCalled()
	expect(f.archive.ensurePostedInvoicePdf).not.toHaveBeenCalled()
	expect(f.invoice).toEqual(original)
	assertNoFinancialWrites(f)
})

it.each(["update", "post"])(
	"holds a legacy reserved-number draft for review during %s without clearing its number or block",
	async action => {
		const f = fixture()
		f.invoice.manualSerial = null
		f.metadata.manualSerial = null
		f.metadata.offlineBlockId = "72"
		const original = structuredClone(f.invoice)
		await expect(
			action === "update"
				? f.service.update({ ...input, id: 5 }, "actor")
				: f.service.post(5, "actor")
		).rejects.toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
		expect(f.invoice).toEqual(original)
		expect(f.metadata.offlineBlockId).toBe("72")
		expect(f.service.computeTotals).not.toHaveBeenCalled()
		assertNoFinancialWrites(f)
	}
)

it("leaves an already-posted paper invoice unchanged on the idempotent posting boundary", async () => {
	const f = fixture()
	Object.assign(f.invoice, { status: "posted", canonicalJournalEntryId: 77 })
	f.metadata.offlineBlockId = "72"
	const original = structuredClone(f.invoice)
	await expect(f.service.postWithinTransaction(f.tx, 5, "actor")).resolves.toBe(false)
	expect(f.tx.execute).not.toHaveBeenCalled()
	expect(f.invoice).toEqual(original)
	assertNoFinancialWrites(f)
})

it.each(["system_issued", "historical"])(
	"does not confuse %s source data or free-text line items with paper recovery",
	async recordOrigin => {
		const f = fixture()
		f.service.assertCreateUpdatePreconditions.mockRejectedValue(
			new Error("ordinary validation reached")
		)
		await expect(
			f.service.create({ ...input, recordOrigin, originalInvoiceNo: "ORIGINAL-1" }, {}, "actor")
		).rejects.toThrow("ordinary validation reached")
		expect(f.transaction).not.toHaveBeenCalled()
	}
)

function issuedPaper(f: ReturnType<typeof fixture>) {
	Object.assign(f.invoice, {
		status: "posted",
		postingStatus: "posted",
		canonicalJournalEntryId: 77,
	})
}

it("does not mint a new public sharing link for a paper original", async () => {
	const f = fixture()
	issuedPaper(f)
	await expect(f.service.createBuyerLink(5, "actor")).rejects.toThrow(PAPER_RECOVERY_GATE_MESSAGE)
	assertNoFinancialWrites(f)
})

it("rejects paper-original email before creating a delivery attempt or sending SMTP", async () => {
	const f = fixture()
	issuedPaper(f)
	await expect(f.service.deliverBuyerCopy(5, "actor")).rejects.toThrow(PAPER_RECOVERY_GATE_MESSAGE)
	expect(f.service.recordBuyerDelivery).not.toHaveBeenCalled()
	expect(f.service.email.sendBuyerDocument).not.toHaveBeenCalled()
	assertNoFinancialWrites(f)
})

it("keeps a previously issued paper copy accessible through its existing valid public link", async () => {
	const f = fixture()
	issuedPaper(f)
	const document = Object.freeze({
		receipt: Object.freeze({ companyId: "company-a", documentNo: "PAPER-000005", isDraft: false }),
		template: Object.freeze({ sellerAddress: "Original registered paper address" }),
	})
	f.service.buyerLink = jest.fn(async () => ({
		companyId: "company-a",
		salesInvoiceId: 5,
		expiresAt: new Date("2026-12-09T00:00:00Z"),
	}))
	f.service.buyerInvoiceDocument = jest.fn(async () => document)
	await expect(f.service.publicBuyerInvoice("existing-valid-token")).resolves.toMatchObject({
		invoiceNo: "PAPER-000005",
		html: "existing frozen paper copy",
	})
	expect(document.receipt.documentNo).toBe("PAPER-000005")
	assertNoFinancialWrites(f)
})
