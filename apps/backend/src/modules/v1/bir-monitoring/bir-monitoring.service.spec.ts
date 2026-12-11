import { createHash } from "node:crypto"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordAuditEvent } from "@repo/db/audit-log"

import { requireBirMonitoringAccess } from "@/common/security/bir-monitoring-access"

import { renderCreditMemoPdf } from "../adjustment-documents/adjustment-document-pdf"
import { BirMonitoringService } from "./bir-monitoring.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/audit-log", () => ({ recordAuditEvent: jest.fn() }))
jest.mock("@/common/security/bir-monitoring-access", () => ({
	requireBirMonitoringAccess: jest.fn(),
}))
jest.mock("../adjustment-documents/adjustment-document-pdf", () => ({
	renderCreditMemoPdf: jest.fn(),
}))
jest.mock("../../document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

const officer = { id: "officer", companyId: null }
const company = { id: "taxpayer-a", name: "Synthetic Taxpayer" }
const query = { companyId: company.id, year: 2026, kind: "invoices" as const, page: 1 }
const invoice = {
	id: "31",
	occurredAt: "2026-01-01",
	reference: "INV-0000031",
	status: "posted",
	detail: "sales_invoice",
	amount: "99999999999999.97",
}

function fixture() {
	const execute = jest.fn()
	const transaction = jest.fn(async callback => callback({ execute }))
	const service = Object.create(BirMonitoringService.prototype) as BirMonitoringService
	const documents = { getContent: jest.fn() }
	Object.defineProperty(service, "db", { value: { transaction, execute } })
	Object.defineProperty(service, "documents", { value: documents })
	jest.mocked(requireBirMonitoringAccess).mockResolvedValue({
		actor: officer,
		companyIds: [company.id],
	} as never)
	return { service, execute, transaction, documents }
}

beforeEach(() => jest.resetAllMocks())

it("limits the company picker to the officer's exact grant identifiers", async () => {
	const f = fixture()
	f.execute.mockResolvedValueOnce({ rows: [company] })
	await expect(f.service.companies(officer.id)).resolves.toEqual({ companies: [company] })
	const picker = new PgDialect().sqlToQuery(f.execute.mock.calls[0]![0])
	expect(picker.params).toEqual([[company.id]])
	expect(picker.sql).toMatch(/c\.id = ANY\(\$1::text\[\]\)/)
	expect(picker.sql).not.toMatch(/c\.\*|registered_email|registered_phone/)
})

it("blocks an unassigned company before any company data is queried", async () => {
	const f = fixture()
	await expect(
		f.service.records("officer", { ...query, companyId: "other" })
	).rejects.toMatchObject({
		status: 403,
	})
	expect(f.execute).not.toHaveBeenCalled()
	expect(recordAuditEvent).not.toHaveBeenCalled()
})

it("returns one bounded page of records only after appending the scoped officer access event", async () => {
	const f = fixture()
	f.execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [company] })
		.mockResolvedValueOnce({ rows: Array.from({ length: 51 }, () => invoice) })
	jest.mocked(recordAuditEvent).mockResolvedValue(11)
	const result = await f.service.records(officer.id, query)
	expect(result).toMatchObject({
		company,
		year: 2026,
		page: 1,
		pageSize: 50,
		hasMore: true,
	})
	expect(result.records).toHaveLength(50)
	expect(result).not.toHaveProperty("exerciseType")
	expect(result.records[0]).toEqual(invoice)
	expect(requireBirMonitoringAccess).toHaveBeenCalledWith(officer.id, { execute: f.execute })
	const lastQuery = new PgDialect().sqlToQuery(f.execute.mock.calls[2]![0])
	expect(lastQuery.sql).toMatch(/i\.company_id\s*=\s*\$\d/)
	expect(lastQuery.params).toEqual(expect.arrayContaining([company.id, 51, 0]))
	expect(recordAuditEvent).toHaveBeenCalledWith(expect.anything(), {
		companyId: company.id,
		userId: officer.id,
		actorRole: "bir-monitoring-officer",
		action: "read",
		module: "bir-monitoring",
		entityName: "Company monitoring report",
		entityId: company.id,
		activity: "Viewed company monitoring records",
		newValues: { year: 2026, kind: "invoices", page: 1, recordCount: 50 },
	})
})

it("returns and audits the exercise type when an officer filters continuity records", async () => {
	const f = fixture()
	f.execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [company] })
		.mockResolvedValueOnce({ rows: [] })
	jest.mocked(recordAuditEvent).mockResolvedValue(12)

	const result = await f.service.records(officer.id, {
		...query,
		kind: "continuity",
		exerciseType: "backup",
	})

	expect(result).toMatchObject({ kind: "continuity", exerciseType: "backup", records: [] })
	expect(recordAuditEvent).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId: company.id,
			userId: officer.id,
			newValues: {
				year: 2026,
				kind: "continuity",
				page: 1,
				recordCount: 0,
				exerciseType: "backup",
			},
		})
	)
})

it("withholds rows when the audit event cannot be recorded", async () => {
	const f = fixture()
	f.execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [company] })
		.mockResolvedValueOnce({ rows: [invoice] })
	jest.mocked(recordAuditEvent).mockRejectedValueOnce(new Error("connection details"))
	await expect(f.service.records(officer.id, query)).rejects.toMatchObject({
		status: 503,
		message: expect.not.stringContaining("connection details"),
	})
})

it("retrieves only scoped certification attempts and exposes safe descriptions of document results", async () => {
	const f = fixture()
	const transmission = {
		...invoice,
		id: "attempt-test",
		detail: "CAS certification attempt",
		transmissionEvidence: {
			profile: "cas-v2.2",
			submitId: "20987654-20261128-012345abcdef",
			attemptNo: 2,
			resultCode: "EIS_PARTIALLY_ACCEPTED",
			acknowledgmentId: "BIR-20261128150045-LOCAL",
			acknowledgedAt: "2026-11-28T07:00:46.000Z",
			providerRespondedAt: "2026-11-28T07:00:45.000Z",
			rejectionMessage: "BIR reported a partial result for this submission.",
			documentResults: [
				{ invoiceUid: "202611282098765400000015", status: "accepted", code: "SUC001" },
				{
					invoiceUid: "202611282098765400000016",
					status: "rejected",
					code: "ERR014",
					message: "Private provider content",
				},
			],
		},
	}
	f.execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [company] })
		.mockResolvedValueOnce({ rows: [transmission] })
	jest.mocked(recordAuditEvent).mockResolvedValue(13)
	const evidence = await f.service.records(officer.id, { ...query, kind: "transmission" })
	const selection = new PgDialect().sqlToQuery(f.execute.mock.calls[2]![0])
	expect(selection.params).toEqual(expect.arrayContaining([company.id, 51, 0]))
	expect(selection.sql).toMatch(/c\.company_id=s\.company_id/)
	expect(selection.sql).toMatch(/s\.company_id\s*=\s*\$\d/)
	expect(selection.sql).toContain("IN ('cas-v2.1','cas-v2.2')")
	expect(selection.sql).toContain("c.provider_responded_at")
	expect(evidence.records[0]?.transmissionEvidence).toMatchObject({
		acknowledgmentId: transmission.transmissionEvidence.acknowledgmentId,
		acknowledgedAt: transmission.transmissionEvidence.acknowledgedAt,
		providerRespondedAt: transmission.transmissionEvidence.providerRespondedAt,
		rejectionMessage: transmission.transmissionEvidence.rejectionMessage,
		documentResults: [
			{ status: "accepted", message: "BIR accepted this document." },
			{ status: "rejected", message: "The transaction classification failed BIR validation." },
		],
	})
	expect(JSON.stringify(evidence)).not.toContain("Private provider content")
	expect(recordAuditEvent).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId: company.id,
			newValues: expect.objectContaining({ kind: "transmission" }),
		})
	)
})

const creditMemo = {
	id: 21,
	invoiceId: 31,
	branchId: 9,
	terminalId: 2,
	documentNo: "CM-21",
	documentType: "sales_return",
	originalDocumentNo: "INV-31",
	issuedAt: new Date("2026-01-02T03:00:00.000Z"),
	originalSnapshot: { customer: { name: "Private sample buyer" } },
	adjustmentSnapshot: {},
}

it("renders the retained memo and audits exact bytes in the same authorized transaction", async () => {
	const f = fixture()
	f.execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [creditMemo] })
	const bytes = Buffer.from("%PDF-1.3\n")
	jest.mocked(renderCreditMemoPdf).mockResolvedValue(bytes)
	jest.mocked(recordAuditEvent).mockResolvedValue(33)
	await expect(f.service.creditMemoPdf(officer.id, company.id, creditMemo.id)).resolves.toEqual({
		bytes,
		fileName: "credit-memo-CM-21.pdf",
	})
	const tx = { execute: f.execute }
	expect(requireBirMonitoringAccess).toHaveBeenCalledWith(officer.id, tx)
	const selection = new PgDialect().sqlToQuery(f.execute.mock.calls[1]![0])
	expect(selection.params).toEqual([company.id, creditMemo.id])
	expect(renderCreditMemoPdf).toHaveBeenCalledWith(creditMemo)
	expect(recordAuditEvent).toHaveBeenCalledWith(tx, {
		companyId: company.id,
		branchId: creditMemo.branchId,
		terminalId: creditMemo.terminalId,
		userId: officer.id,
		actorRole: "bir-monitoring-officer",
		action: "read",
		module: "bir-monitoring",
		entityName: "adjustment_document",
		entityId: "21",
		activity: "Downloaded a posted credit memo PDF",
		newValues: {
			invoiceId: creditMemo.invoiceId,
			documentNo: "CM-21",
			originalInvoiceNo: "INV-31",
			format: "pdf",
			byteSize: bytes.byteLength,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		},
	})
})

it("does not render or audit a credit memo outside the grant or company-scoped lookup", async () => {
	const f = fixture()
	await expect(f.service.creditMemoPdf(officer.id, "other", 21)).rejects.toMatchObject({
		status: 403,
	})
	expect(f.execute).not.toHaveBeenCalled()
	f.execute.mockResolvedValue({ rows: [] })
	await expect(f.service.creditMemoPdf(officer.id, company.id, 21)).rejects.toMatchObject({
		status: 404,
	})
	expect(renderCreditMemoPdf).not.toHaveBeenCalled()
	expect(recordAuditEvent).not.toHaveBeenCalled()
})

it("withholds the officer credit memo PDF when the audit cannot commit", async () => {
	const f = fixture()
	f.execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [creditMemo] })
	jest.mocked(renderCreditMemoPdf).mockResolvedValue(Buffer.from("%PDF-1.3\n"))
	jest.mocked(recordAuditEvent).mockRejectedValueOnce(new Error("private connection details"))
	await expect(
		f.service.creditMemoPdf(officer.id, company.id, creditMemo.id)
	).rejects.toMatchObject({
		status: 503,
		message: "The credit memo could not be read and recorded. Try again.",
	})
})

const originalPdf = Buffer.from("%PDF-1.7\nretained invoice")
const originalInvoice = {
	documentId: "fa621c2b-4383-4d52-9898-5eb5d55a9e32",
	invoiceId: 31,
	branchId: 9,
	terminalId: 2,
	documentNumber: "INV-31",
	pdfReady: true,
	byteSize: originalPdf.length,
	pdfSha256: createHash("sha256").update(originalPdf).digest("hex"),
}

it("returns only the verified original issued PDF and records the exact delivery after a fresh grant check", async () => {
	const f = fixture()
	f.execute.mockResolvedValue({ rows: [originalInvoice] })
	f.documents.getContent.mockResolvedValue({ bytes: originalPdf, filename: "original.pdf" })
	jest.mocked(recordAuditEvent).mockResolvedValue(44)
	await expect(f.service.issuedInvoice(officer.id, company.id, 31, "pdf")).resolves.toEqual({
		bytes: originalPdf,
		fileName: "invoice-INV-31.pdf",
		digest: originalInvoice.pdfSha256,
	})
	expect(requireBirMonitoringAccess).toHaveBeenCalledTimes(2)
	expect(f.documents.getContent).toHaveBeenCalledWith(
		company.id,
		originalInvoice.documentId,
		undefined,
		{ originalOnly: true }
	)
	const lookup = new PgDialect().sqlToQuery(f.execute.mock.calls[1]![0])
	expect(lookup.sql).toMatch(/invoice_posted/)
	expect(lookup.sql).toMatch(/payment_id IS NULL/)
	expect(lookup.sql).toMatch(/i\.status\s*<>\s*'draft'/)
	expect(lookup.params).toEqual(expect.arrayContaining([company.id, 31]))
	expect(recordAuditEvent).toHaveBeenCalledWith(
		{ execute: f.execute },
		expect.objectContaining({
			companyId: company.id,
			userId: officer.id,
			branchId: 9,
			terminalId: 2,
			entityId: originalInvoice.documentId,
			newValues: expect.objectContaining({
				invoiceId: 31,
				format: "pdf",
				byteSize: originalPdf.length,
				sha256: originalInvoice.pdfSha256,
			}),
		})
	)
})

it("cannot download an original for a different taxpayer or after the grant disappears", async () => {
	const f = fixture()
	await expect(
		f.service.issuedInvoice(officer.id, "other-company", 31, "pdf")
	).rejects.toMatchObject({ status: 403 })
	expect(f.execute).not.toHaveBeenCalled()
	f.execute.mockResolvedValue({ rows: [originalInvoice] })
	f.documents.getContent.mockResolvedValue({ bytes: originalPdf, filename: "original.pdf" })
	jest
		.mocked(requireBirMonitoringAccess)
		.mockResolvedValueOnce({ actor: officer, companyIds: [company.id] } as never)
		.mockResolvedValueOnce({ actor: officer, companyIds: [] } as never)
	await expect(f.service.issuedInvoice(officer.id, company.id, 31, "pdf")).rejects.toMatchObject({
		status: 403,
	})
	expect(recordAuditEvent).not.toHaveBeenCalled()
})

it("withholds original PDF bytes when they fail integrity or the access audit does not persist", async () => {
	const f = fixture()
	f.execute.mockResolvedValue({ rows: [originalInvoice] })
	f.documents.getContent.mockResolvedValueOnce({
		bytes: Buffer.from("%PDF-1.7\nmodified invoice"),
		filename: "changed.pdf",
	})
	await expect(f.service.issuedInvoice(officer.id, company.id, 31, "pdf")).rejects.toMatchObject({
		status: 503,
	})
	expect(recordAuditEvent).not.toHaveBeenCalled()
	f.documents.getContent.mockResolvedValueOnce({ bytes: originalPdf, filename: "original.pdf" })
	jest.mocked(recordAuditEvent).mockResolvedValueOnce(null)
	await expect(f.service.issuedInvoice(officer.id, company.id, 31, "pdf")).rejects.toMatchObject({
		status: 503,
	})
})

it("exports frozen invoice source data with a digest while the retained PDF is pending", async () => {
	const f = fixture()
	const snapshot = {
		version: 1,
		receipt: {
			companyId: company.id,
			documentNo: "INV-31",
			isDraft: false,
			isElectronicInvoice: true,
			transactionDate: "2026-12-09",
			salesType: "cash",
			sellerRegisteredName: "Seller",
			sellerTin: "000-000-000-00000",
			sellerAddress: "Sample street",
			customerName: "Customer",
			lineItems: [
				{ description: "Service", quantity: 1, unitPrice: 112, amount: 112, vatAmount: 12 },
			],
			grossAmount: 112,
			discountAmount: 0,
			vatableSales: 100,
			outputVat: 12,
			netAmount: 112,
		},
	}
	f.execute.mockResolvedValue({ rows: [{ ...originalInvoice, pdfReady: false, snapshot }] })
	jest.mocked(recordAuditEvent).mockResolvedValue(44)
	const { bytes, digest, fileName } = await f.service.issuedInvoice(
		officer.id,
		company.id,
		31,
		"json"
	)
	expect(fileName).toBe("invoice-INV-31-sales-data.json")
	expect(digest).toBe(createHash("sha256").update(bytes).digest("hex"))
	expect(JSON.parse(bytes.toString())).toMatchObject({
		format: "quanby-invoice-sales-data",
		birSubmission: false,
		source: { archiveDocumentId: originalInvoice.documentId },
		invoice: { number: "INV-31" },
	})
	expect(f.documents.getContent).not.toHaveBeenCalled()
	expect(recordAuditEvent).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			action: "export",
			newValues: expect.objectContaining({ format: "json", sha256: digest }),
		})
	)
})
