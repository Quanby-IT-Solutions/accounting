import { NotFoundException } from "@nestjs/common"
import { randomBytes } from "node:crypto"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { printedInvoiceQrUrl } from "@/modules/document-archive/invoice-printed-qr"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Printed QR tests must never connect to a database.")
	}),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 42),
}))
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({
		buildInvoicePdfHtml: jest.fn(async () => "<p>Issued invoice</p>"),
		renderInvoicePdf: jest.fn(async () => Buffer.from("fixture-issued-pdf")),
	}),
	{ virtual: true }
)

const savedSecret = process.env.BETTER_AUTH_SECRET

beforeEach(() => {
	jest.clearAllMocks()
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
})
afterAll(() => {
	if (savedSecret === undefined) delete process.env.BETTER_AUTH_SECRET
	else process.env.BETTER_AUTH_SECRET = savedSecret
})

function fixture(invoice: Record<string, unknown> = {}, date = new Date()) {
	const row = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		status: "posted",
		postingStatus: "posted",
		paymentStatus: "unpaid",
		recordOrigin: "system_issued",
		...invoice,
	}
	const get = jest.fn(async () => row)
	const db = {
		select: () => ({
			from: () => ({
				where: () => ({ limit: async () => [{ companyId: "company-a", transactionDate: date }] }),
			}),
		}),
	}
	const service = Object.assign(Object.create(SalesInvoiceOfficialReceiptService.prototype), {
		db,
		get,
		buyerInvoiceDocument: async () => ({ receipt: { documentNo: "INV-000005" }, template: {} }),
	}) as SalesInvoiceOfficialReceiptService
	const token = printedInvoiceQrUrl("company-a", 5, "https://invoices.example.test")!
		.split("/")
		.at(-1)!
	return { service, get, token }
}

it("opens the invoice and PDF without sign-in and audits each opening as a printed QR", async () => {
	const { service, token } = fixture({}, new Date("2026-12-16T00:00:00Z"))
	await expect(service.publicBuyerInvoice(token)).resolves.toEqual({
		invoiceNo: "INV-000005",
		expiresAt: "2036-12-16T00:00:00.000Z",
		html: "<p>Issued invoice</p>",
	})
	await expect(service.publicBuyerInvoicePdf(token)).resolves.toMatchObject({
		filename: "invoice-INV-000005.pdf",
	})
	const audits = jest.mocked(recordWorkspaceAudit).mock.calls.map(([, audit]) => audit)
	expect(audits).toHaveLength(2)
	for (const audit of audits) {
		expect(audit).toMatchObject({
			companyId: "company-a",
			entityId: "5",
			userId: null,
			newValues: { accessMethod: "buyer-link", deliveryMode: "qr", printedQr: true },
		})
		expect(audit.newValues).not.toHaveProperty("buyerLinkId")
		expect(JSON.stringify(audit)).not.toContain(token)
	}
})

it("refuses a guessed code and an expired one before reading the invoice", async () => {
	const { service, get } = fixture()
	await expect(service.publicBuyerInvoice(`p1_5_${"A".repeat(22)}`)).rejects.toBeInstanceOf(
		NotFoundException
	)
	const old = fixture({}, new Date("2010-01-01T00:00:00Z"))
	await expect(old.service.publicBuyerInvoice(old.token)).rejects.toBeInstanceOf(NotFoundException)
	expect(get).not.toHaveBeenCalled()
	expect(old.get).not.toHaveBeenCalled()
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it.each([{ status: "draft" }, { status: "voided" }, { status: "cancelled" }])(
	"never shows an invoice that is not issued: %o",
	async invoice => {
		const { service, token } = fixture(invoice)
		await expect(service.publicBuyerInvoice(token)).rejects.toBeInstanceOf(NotFoundException)
	}
)
