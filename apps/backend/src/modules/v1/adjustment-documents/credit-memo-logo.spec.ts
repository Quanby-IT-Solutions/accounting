import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { renderCreditMemoPdf } from "./adjustment-document-pdf"
import { loadCreditMemoLogo } from "./credit-memo-logo"

const mockExecute = jest.fn()
const mockGetFile = jest.fn()
jest.mock("@repo/db/client", () => ({ createDBClient: () => ({ execute: mockExecute }) }))
jest.mock("@/modules/s3/s3.service", () => ({
	S3Service: class {
		getFile = mockGetFile
	},
}))

const png = readFileSync(resolve(__dirname, "../../../assets/quanby.png"))
const key = (company: string) =>
	`companies/${company}/receipt-template-logos/7a1f0e7e-1111-4222-8333-444455556666.png`
const saved = (company = "company-a") => `/upload/file?key=${encodeURIComponent(key(company))}`
const urls = (...values: Array<string | null>) =>
	mockExecute.mockResolvedValue({ rows: [{ urls: values }] })

const document = {
	documentNo: "CM-1",
	documentType: "sales_return",
	originalDocumentNo: "SI-1",
	issuedAt: "2026-12-02T10:00:00Z",
	originalSnapshot: { seller: { registeredName: "Captured Seller" } },
	adjustmentSnapshot: { creditedLines: [{ description: "Line", netAmount: "1.00" }] },
	companyId: "company-a",
	originalSalesInvoiceId: 11,
}

beforeEach(() => {
	mockExecute.mockReset()
	mockGetFile.mockReset().mockResolvedValue(png)
})

it("prefers the logo on the issued invoice, then the template, then Company Profile", async () => {
	urls(null, null, saved())
	await expect(loadCreditMemoLogo(document)).resolves.toEqual(png)
	expect(mockGetFile).toHaveBeenCalledWith(
		key("company-a"),
		expect.any(Number),
		expect.any(AbortSignal)
	)
	urls("/quanby.png", saved(), null)
	await expect(loadCreditMemoLogo(document)).resolves.toEqual(png)
})

it("prints no logo when the company has none, and never reads storage", async () => {
	urls(null, null, null)
	await expect(loadCreditMemoLogo(document)).resolves.toBeUndefined()
	expect(mockGetFile).not.toHaveBeenCalled()
	await expect(loadCreditMemoLogo({})).resolves.toBeUndefined()
})

it("refuses another company's file and an untrusted address", async () => {
	for (const url of [saved("company-b"), "https://example.invalid/logo.png", "file:///etc/hosts"]) {
		urls(url, null, null)
		await expect(loadCreditMemoLogo(document)).resolves.toBeUndefined()
	}
	expect(mockGetFile).not.toHaveBeenCalled()
})

it("embeds the logo in the PDF, and an unreadable one never withholds the document", async () => {
	const images = (pdf: Buffer) => pdf.toString("latin1").split("/Subtype /Image").length - 1
	urls(saved())
	expect(images(await renderCreditMemoPdf(document))).toBeGreaterThan(0)
	mockGetFile.mockRejectedValue(new Error("storage offline"))
	const without = await renderCreditMemoPdf(document)
	expect(without.subarray(0, 5).toString()).toBe("%PDF-")
	expect(images(without)).toBe(0)
})
