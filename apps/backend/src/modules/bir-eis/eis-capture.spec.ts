import { PgDialect } from "drizzle-orm/pg-core"

import { capturePostedInvoiceForEis } from "./eis-capture"
import { enqueueEisSubmission } from "./eis-repository"

jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))
jest.mock("./eis-repository", () => ({ enqueueEisSubmission: jest.fn() }))

const archiveDocumentId = "d082aec3-b2a0-48c1-aad5-70cf0b5de4d8"
const companyId = "company-a"
const documentNo = "000025"
const invoiceId = 25
const issued = {
	version: 1,
	companyId,
	branchId: 3,
	documentNo,
	ownBilling: false,
	identity: { companyId, invoiceId, branchId: 3, paymentId: null },
	receipt: {
		companyId,
		documentNo,
		isDraft: false,
		isElectronicInvoice: true,
		privateAmount: "12.00",
	},
	hasGroupDiscount: false,
	postingCosts: { originalStockCost: "private-cost" },
	eisSource: {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			id: invoiceId,
			companyId,
			documentNo,
			withholdingTaxAllocation: { vatable: "5.01", vat_exempt: "2.00" },
		},
		seller: { registeredName: "Original Seller" },
		buyer: { name: "Original Buyer" },
		lines: [
			{ lineNo: 1, taxType: "vatable" },
			{ lineNo: 2, taxType: "vat_exempt" },
		],
	},
}

const originalProviderCompany = process.env.ESP_OWN_BILLING_COMPANY_ID
const originalCertificationCompany = process.env.BIR_EIS_COMPANY_ID
beforeEach(() => {
	jest.clearAllMocks()
	process.env.ESP_OWN_BILLING_COMPANY_ID = "esp-company"
	process.env.BIR_EIS_COMPANY_ID = companyId
})
afterEach(() => {
	if (originalProviderCompany === undefined) delete process.env.ESP_OWN_BILLING_COMPANY_ID
	else process.env.ESP_OWN_BILLING_COMPANY_ID = originalProviderCompany
	if (originalCertificationCompany === undefined) delete process.env.BIR_EIS_COMPANY_ID
	else process.env.BIR_EIS_COMPANY_ID = originalCertificationCompany
})

it("queues the exact original electronic archive for all tax classes in one transaction", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [issued] }) }
	jest.mocked(enqueueEisSubmission).mockResolvedValue("queued-id")
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).resolves.toBe(
		"queued-id"
	)
	const query = new PgDialect().sqlToQuery(tx.execute.mock.calls[0]![0])
	expect(query.params).toEqual([archiveDocumentId, invoiceId])
	expect(query.sql).toContain("d.event='invoice_posted'")
	expect(query.sql).toContain("i.company_id=d.company_id")
	expect(enqueueEisSubmission).toHaveBeenCalledWith(tx, {
		companyId,
		invoiceId,
		documentNo,
		snapshot: {
			version: 2,
			profile: "cas-v2.2",
			archiveDocumentId,
			ownBilling: false,
			archive: {
				version: 1,
				receipt: { companyId, documentNo, isDraft: false, isElectronicInvoice: true },
				eisSource: issued.eisSource,
			},
		},
	})
})

it("does not queue an invoice from a different company under the ESP's certification account", async () => {
	process.env.BIR_EIS_COMPANY_ID = "esp-company"
	const tx = { execute: jest.fn().mockResolvedValue([{ ...issued, ownBilling: true }]) }
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).resolves.toBeNull()
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
})

it("only queues the ESP's own billing when its company uses the configured account", async () => {
	process.env.ESP_OWN_BILLING_COMPANY_ID = companyId
	const tx = {
		execute: jest
			.fn()
			.mockResolvedValueOnce([issued])
			.mockResolvedValueOnce([{ ...issued, ownBilling: true }]),
	}
	jest.mocked(enqueueEisSubmission).mockResolvedValue("own-billing-queue-id")
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).resolves.toBeNull()
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).resolves.toBe(
		"own-billing-queue-id"
	)
	const insert = jest.mocked(enqueueEisSubmission).mock.calls[0]![1]
	expect(insert.snapshot.ownBilling).toBe(true)
	expect(new PgDialect().sqlToQuery(tx.execute.mock.calls[0]![0]).sql).toContain(
		'i.own_billing AS "ownBilling"'
	)
})

it("leaves the transaction untouched when the trusted ESP company is unavailable", async () => {
	delete process.env.ESP_OWN_BILLING_COMPANY_ID
	const tx = { execute: jest.fn() }
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).resolves.toBeNull()
	expect(tx.execute).not.toHaveBeenCalled()
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
})

it("records a group discount restriction without copying beneficiary details", async () => {
	const tx = { execute: jest.fn().mockResolvedValue([{ ...issued, hasGroupDiscount: true }]) }
	await capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)
	expect(jest.mocked(enqueueEisSubmission).mock.calls[0]?.[1].snapshot.archive).toMatchObject({
		receipt: { groupDiscountAllocation: true },
	})
})

it.each([
	{ identity: { ...issued.identity, branchId: 2 } },
	{ receipt: { ...issued.receipt, isElectronicInvoice: false } },
	{
		eisSource: {
			...issued.eisSource,
			invoice: { ...issued.eisSource.invoice, companyId: "company-b" },
		},
	},
])("rejects a mismatched source and keeps it out of the queue", async changes => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [{ ...issued, ...changes }] }) }
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).rejects.toThrow(
		"EIS_POSTED_SOURCE_MISMATCH"
	)
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
})

it("does not silently miss an unavailable posted archive", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [] }) }
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).rejects.toThrow(
		"EIS_POSTED_SOURCE_MISSING"
	)
	expect(enqueueEisSubmission).not.toHaveBeenCalled()
})

it("propagates outbox failures to the caller's accounting transaction", async () => {
	const tx = { execute: jest.fn().mockResolvedValue({ rows: [issued] }) }
	jest.mocked(enqueueEisSubmission).mockRejectedValue(new Error("EIS queue unavailable"))
	await expect(capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)).rejects.toThrow(
		"EIS queue unavailable"
	)
})
