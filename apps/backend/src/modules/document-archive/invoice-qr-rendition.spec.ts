import { NotFoundException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import type { DocumentSnapshot } from "./archive-types"
import { DocumentArchiveService } from "./document-archive.service"
import {
	buildInvoiceQrRendition,
	INVOICE_QR_RENDITION_EVENT,
	INVOICE_QR_RENDITION_VERSION,
	invoiceDocumentQrUrl,
	InvoiceQrSourceReviewError,
	invoiceSnapshotHash,
} from "./invoice-qr-rendition"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

const company = "company-a",
	invoiceId = 42
const sourceId = "9cd6a0dc-3ff7-45ed-8b20-1e4f3eb4b93d"
const url = "https://invoices.example.test/app/accounting/sales-invoice/scan/42"
const snapshot = (): DocumentSnapshot => ({
	version: 1,
	sourceIdentity: { companyId: company, invoiceId, branchId: 3, paymentId: null },
	receipt: {
		companyId: company,
		documentNo: "BR-000042",
		isDraft: false,
		documentStatus: "posted",
		customerName: "Original buyer",
		sellerRegisteredName: "Original seller",
		sellerAddress: "Original branch",
		transactionDate: "2026-11-30",
		netAmount: 112,
		totalAmountDue: 112,
		lineItems: [{ description: "Original article", quantity: 1, unitPrice: 112, amount: 112 }],
	} as DocumentSnapshot["receipt"],
	template: { brandName: "Frozen brand" } as DocumentSnapshot["template"],
	postingCosts: {
		protocol: "invoice-posting-cost-v1",
		companyId: company,
		invoiceId,
		journalEntryId: 7,
		lines: [],
	},
})
const source = () => ({
	id: sourceId,
	companyId: company,
	invoiceId,
	documentNumber: "BR-000042",
	event: "invoice_posted",
	snapshot: snapshot(),
})

describe("stable authenticated invoice QR", () => {
	it("keeps a configured application base path and never creates a bearer token", () => {
		expect(invoiceDocumentQrUrl(42, "https://invoices.example.test/app//")).toBe(url)
		expect(invoiceDocumentQrUrl(42, "http://localhost:3001")).toBe(
			"http://localhost:3001/accounting/sales-invoice/scan/42"
		)
	})
	it.each([
		undefined,
		"",
		"ftp://server",
		"https://user:secret@server",
		"https://server?key=secret",
		"https://server#fragment",
		"https://server/path\\other",
		"https://server/\npath",
	])("rejects invalid URL configuration %s", value => {
		expect(invoiceDocumentQrUrl(42, value ?? "")).toBeNull()
	})
	it("clones frozen identities, dates, amounts, lines and costs without mutating the source", () => {
		const original = source(),
			before = structuredClone(original)
		const copy = buildInvoiceQrRendition(original, company, invoiceId, url, "paid")
		expect(original).toEqual(before)
		expect(copy).toEqual({
			...before.snapshot,
			receipt: { ...before.snapshot.receipt, invoiceQrUrl: url },
			qrRendition: {
				protocol: INVOICE_QR_RENDITION_VERSION,
				sourceDocumentId: sourceId,
				sourceSnapshotSha256: invoiceSnapshotHash(before.snapshot),
				invoiceQrUrl: url,
			},
		})
		expect(copy.receipt).not.toBe(original.snapshot.receipt)
		expect(copy.postingCosts).not.toBe(original.snapshot.postingCosts)
	})
	it("keeps private reporting facts on the original archive only", () => {
		const original = source()
		original.snapshot.eisSource = {
			profile: "issued-invoice-sales-reporting-v1",
			buyer: { email: "private@example.test" },
		} as DocumentSnapshot["eisSource"]
		const before = structuredClone(original)
		const copy = buildInvoiceQrRendition(original, company, invoiceId, url, "paid")
		expect(copy).not.toHaveProperty("eisSource")
		expect(copy.qrRendition?.sourceSnapshotSha256).toBe(invoiceSnapshotHash(before.snapshot))
		expect(original).toEqual(before)
	})
	it("hashes the same frozen JSON independently of object key order", () => {
		expect(invoiceSnapshotHash(snapshot())).toBe(
			invoiceSnapshotHash(
				Object.fromEntries(Object.entries(snapshot()).reverse()) as unknown as DocumentSnapshot
			)
		)
	})
	it("can remove only a legacy posted-source draft marker using a locked issued status", () => {
		const original = source()
		original.snapshot.receipt.isDraft = true
		original.snapshot.receipt.documentStatus = "draft"
		const copy = buildInvoiceQrRendition(original, company, invoiceId, url, "paid")
		expect(copy.receipt).toEqual({
			...original.snapshot.receipt,
			invoiceQrUrl: url,
			isDraft: false,
			documentStatus: "paid",
		})
		expect(original.snapshot.receipt.isDraft).toBe(true)
		expect(() => buildInvoiceQrRendition(original, company, invoiceId, url, "draft")).toThrow(
			InvoiceQrSourceReviewError
		)
		original.event = "draft_created"
		expect(() => buildInvoiceQrRendition(original, company, invoiceId, url, "paid")).toThrow(
			InvoiceQrSourceReviewError
		)
	})
	it.each(["voided", "refunded", "cancelled"])(
		"preserves current %s watermark presentation without changing frozen financial facts",
		status => {
			const original = source()
			const copy = buildInvoiceQrRendition(original, company, invoiceId, url, status)
			expect(copy.receipt.documentStatus).toBe(status)
			expect(copy.receipt.netAmount).toBe(original.snapshot.receipt.netAmount)
			expect(copy.receipt.documentNo).toBe(original.snapshot.receipt.documentNo)
			expect(original.snapshot.receipt.documentStatus).toBe("posted")
		}
	)
	it.each([
		"company",
		"invoice",
		"receipt-company",
		"number",
		"captured-company",
		"captured-invoice",
		"payment",
	])("rejects inconsistent frozen %s evidence", field => {
		const saved = source()
		if (field === "company") saved.companyId = "other"
		if (field === "invoice") saved.invoiceId = 9
		if (field === "receipt-company") saved.snapshot.receipt.companyId = "other"
		if (field === "number") saved.snapshot.receipt.documentNo = "CHANGED"
		if (field === "captured-company") saved.snapshot.sourceIdentity!.companyId = "other"
		if (field === "captured-invoice") saved.snapshot.sourceIdentity!.invoiceId = 9
		if (field === "payment") saved.snapshot.sourceIdentity!.paymentId = 9
		expect(() => buildInvoiceQrRendition(saved, company, invoiceId, url, "posted")).toThrow(
			InvoiceQrSourceReviewError
		)
	})
})

function fixture() {
	const current = {
		id: invoiceId,
		company_id: company,
		branch_id: 3,
		status: "paid",
		record_origin: "system_issued",
		manual_serial: null as string | null,
	}
	let savedSource: ReturnType<typeof source> | null = source()
	const originals = structuredClone(savedSource)
	const inserted: Array<{
		id: string
		status: string
		snapshot: DocumentSnapshot
		document_number: string
	}> = []
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	let inTransaction = false
	const execute = jest.fn(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const compiled = new PgDialect().sqlToQuery(query)
		queries.push(compiled)
		if (compiled.sql.includes("FROM sales_invoice")) return [current]
		if (compiled.sql.includes('AS "companyId"')) return savedSource ? [savedSource] : []
		if (compiled.sql.includes("SELECT id,status,document_number"))
			return inserted.filter(
				row =>
					compiled.params.includes(row.snapshot.qrRendition?.protocol) &&
					row.snapshot.receipt.documentStatus ===
						(current.status === "paid" ? "posted" : current.status)
			)
		if (compiled.sql.includes("INSERT INTO transaction_documents")) {
			const json = compiled.params.find(
				value => typeof value === "string" && value.startsWith('{"version":')
			)
			inserted.push({
				id: String(compiled.params[0]),
				status: "pending",
				snapshot: JSON.parse(String(json)),
				document_number: "BR-000042",
			})
		}
		return []
	})
	let tail: Promise<unknown> = Promise.resolve()
	const transaction = jest.fn((callback: (tx: { execute: typeof execute }) => Promise<unknown>) => {
		const next = tail.then(async () => {
			inTransaction = true
			try {
				return await callback({ execute })
			} finally {
				inTransaction = false
			}
		})
		tail = next.catch(() => {})
		return next
	})
	const storage = { uploadBuffer: jest.fn(), getFile: jest.fn() }
	const service = new DocumentArchiveService(storage as never, { execute, transaction } as never)
	const process = jest.spyOn(service, "processDocument").mockImplementation(async () => {
		expect(inTransaction).toBe(false)
		return false
	})
	return {
		service,
		process,
		current,
		inserted,
		originals,
		queries,
		storage,
		setSource: (value: typeof savedSource) => {
			savedSource = value
		},
	}
}

describe("append-only QR rendition save", () => {
	beforeEach(() => {
		jest
			.mocked(recordWorkspaceAudit)
			.mockReset()
			.mockResolvedValue(undefined as never)
	})
	it("inserts one frozen copy and never calls invoice updates, series, journals or original-row updates", async () => {
		const f = fixture()
		const result = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"operator:qr",
			"https://invoices.example.test/app"
		)
		expect(result).toMatchObject({
			invoiceId,
			event: INVOICE_QR_RENDITION_EVENT,
			created: true,
			status: "pending",
			documentNumber: "BR-000042",
		})
		expect(f.inserted).toHaveLength(1)
		expect(f.inserted[0]!.snapshot.receipt).toEqual({
			...f.originals.snapshot.receipt,
			invoiceQrUrl: url,
		})
		const lock = f.queries.find(q => q.sql.includes("FOR UPDATE"))!
		expect(lock.sql).toMatch(/company_id=\$2 FOR UPDATE/)
		expect(lock.params).toEqual([invoiceId, company])
		expect(f.queries.map(q => q.sql).join(" ")).not.toMatch(
			/UPDATE |DELETE |journal_entries|document_series|sales_payments/
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	})
	it("records an explicit CLI operator marker without impersonating a user or requiring a fake user FK", async () => {
		const f = fixture()
		await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"operator:qr-refresh",
			"https://invoices.example.test/app",
			{ operatorMarker: true }
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				userId: null,
				userName: "operator:qr-refresh",
				newValues: expect.objectContaining({ operatorMarker: "operator:qr-refresh" }),
			})
		)
		const insert = f.queries.find(q => q.sql.includes("INSERT INTO transaction_documents"))!
		expect(insert.params.at(-1)).toBe("operator:qr-refresh")
	})
	it("serializes duplicate saves and reuses the committed pending rendition", async () => {
		const f = fixture()
		const [a, b] = await Promise.all([
			f.service.refreshInvoiceQr(company, invoiceId, "op", "https://invoices.example.test/app"),
			f.service.refreshInvoiceQr(company, invoiceId, "op", "https://invoices.example.test/app"),
		])
		expect(a.id).toBe(b.id)
		expect([a.created, b.created]).toEqual([true, false])
		expect(f.inserted).toHaveLength(1)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	})
	it.each([
		"invoice-qr-rendition-v1",
		"invoice-qr-rendition-v2",
		"invoice-qr-rendition-v3",
		"invoice-qr-rendition-v4",
		"invoice-qr-rendition-v5",
		"invoice-qr-rendition-v6",
	] as const)("retains %s and saves the corrected v7 layout once", async protocol => {
		const f = fixture()
		const previous = buildInvoiceQrRendition(source(), company, invoiceId, url, "paid")
		previous.qrRendition!.protocol = protocol
		const legacy = {
			id: "e84887b9-5f6c-4e23-a52b-dd73b6d278bb",
			status: "ready",
			snapshot: previous,
			document_number: "BR-000042",
		}
		f.inserted.push(legacy)
		const original = structuredClone(legacy)

		const updated = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		expect(updated.created).toBe(true)
		expect(updated.id).not.toBe(legacy.id)
		expect(f.inserted).toHaveLength(2)
		expect(f.inserted[0]).toEqual(original)
		expect(f.inserted[1]!.snapshot.qrRendition!.protocol).toBe("invoice-qr-rendition-v7")
		expect(f.inserted[1]!.snapshot.receipt).toEqual(previous.receipt)

		const repeated = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		expect(repeated).toMatchObject({ id: updated.id, created: false })
		expect(f.inserted).toHaveLength(2)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const match = f.queries.find(query => query.sql.includes("SELECT id,status,document_number"))!
		expect(match.params).toContain("invoice-qr-rendition-v7")
	})
	it("keeps ready retries read-only and reports successful processing after commit", async () => {
		const f = fixture()
		f.process.mockResolvedValueOnce(true)
		const a = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		expect(a.status).toBe("ready")
		f.inserted[0]!.status = "ready"
		f.process.mockClear()
		const b = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		expect(b).toMatchObject({ id: a.id, created: false, status: "ready" })
		expect(f.process).not.toHaveBeenCalled()
	})
	it("creates a new non-collectible rendition after voiding and reuses it on the next retry", async () => {
		const f = fixture()
		const posted = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		f.current.status = "voided"
		const voided = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		const retry = await f.service.refreshInvoiceQr(
			company,
			invoiceId,
			"op",
			"https://invoices.example.test/app"
		)
		expect(voided.id).not.toBe(posted.id)
		expect(retry.id).toBe(voided.id)
		expect(retry.created).toBe(false)
		expect(f.inserted).toHaveLength(2)
		expect(f.inserted[1]!.snapshot.receipt.documentStatus).toBe("voided")
		expect(f.inserted[0]!.snapshot.receipt.documentStatus).toBe("posted")
		const matching = f.queries.find(
			q => q.sql.includes("IS NOT DISTINCT FROM") && q.params.includes("voided")
		)
		expect(matching).toBeDefined()
	})
	it("retains committed pending work when processing is unavailable", async () => {
		const f = fixture()
		f.process.mockRejectedValue(new Error("private storage diagnostic"))
		await expect(
			f.service.refreshInvoiceQr(company, invoiceId, "op", "https://invoices.example.test/app")
		).resolves.toMatchObject({ status: "pending", created: true })
		expect(f.inserted).toHaveLength(1)
	})
	it.each(["draft", "historical", "manual", "branch", "source-missing"])(
		"refuses %s without appending or processing",
		async kind => {
			const f = fixture()
			if (kind === "draft") f.current.status = "draft"
			if (kind === "historical") f.current.record_origin = "historical"
			if (kind === "manual") f.current.manual_serial = "PAPER-123"
			if (kind === "branch") f.current.branch_id = 4
			if (kind === "source-missing") f.setSource(null)
			await expect(
				f.service.refreshInvoiceQr(company, invoiceId, "op", "https://invoices.example.test/app")
			).rejects.toBeInstanceOf(InvoiceQrSourceReviewError)
			expect(f.inserted).toHaveLength(0)
			expect(f.process).not.toHaveBeenCalled()
		}
	)
	it("rejects another company's row even if a compromised adapter returns it", async () => {
		const f = fixture()
		f.current.company_id = "foreign"
		await expect(
			f.service.refreshInvoiceQr(company, invoiceId, "op", "https://invoices.example.test/app")
		).rejects.toBeInstanceOf(NotFoundException)
		expect(f.inserted).toHaveLength(0)
		expect(f.process).not.toHaveBeenCalled()
	})
})

describe("future capture QR metadata", () => {
	const oldUrl = process.env.FRONTEND_URL
	afterAll(() => {
		if (oldUrl === undefined) delete process.env.FRONTEND_URL
		else process.env.FRONTEND_URL = oldUrl
	})
	it.each(["issued", "draft", "manual", "historical", "missing-url", "payment"])(
		"only marks eligible issued captures: %s",
		async kind => {
			process.env.FRONTEND_URL = kind === "missing-url" ? "" : "https://invoices.example.test/app"
			const captured: DocumentSnapshot[] = []
			const raw = {
				invoice: {
					id: invoiceId,
					company_id: company,
					status: kind === "draft" ? "draft" : "posted",
					record_origin: kind === "historical" ? "historical" : "system_issued",
					manual_serial: kind === "manual" ? "P-1" : null,
					invoice_no: "BR-000042",
					document_type: "sales_invoice",
					transaction_date: "2026-11-30",
					net_amount: "112.00",
					gross_amount: "112.00",
				},
				company: {
					id: company,
					legal_name: "Saved seller",
					business_tax_regime: "non_vat",
					business_address: "Saved HO",
					tin: "123456789",
				},
				lines: [
					{
						line_no: 1,
						description: "Saved line",
						quantity: "1",
						unit_price: "112.00",
						net_amount: "112.00",
					},
				],
				payment: {
					id: 9,
					sales_invoice_id: invoiceId,
					amount: "112.00",
					payment_method: "cash",
					received_at: "2026-11-30",
				},
			}
			const execute = jest.fn(async query => {
				const compiled = new PgDialect().sqlToQuery(query)
				if (compiled.sql.includes("SELECT sales_invoice_id"))
					return [{ sales_invoice_id: invoiceId }]
				if (compiled.sql.includes("SELECT to_jsonb")) return [raw]
				if (compiled.sql.includes("INSERT INTO transaction_documents")) {
					captured.push(
						JSON.parse(
							String(
								compiled.params.find(p => typeof p === "string" && p.startsWith('{"version":'))
							)
						)
					)
					return [{ id: compiled.params[0] }]
				}
				return []
			})
			const service = new DocumentArchiveService({} as never, {} as never)
			if (kind === "payment") await service.capturePayment({ execute }, 9, "payment_recorded", "op")
			else await service.captureInvoice({ execute }, invoiceId, "invoice_posted", "op")
			if (kind === "historical") expect(captured).toHaveLength(0)
			else expect(captured[0]!.receipt.invoiceQrUrl).toBe(kind === "issued" ? url : undefined)
		}
	)
})
