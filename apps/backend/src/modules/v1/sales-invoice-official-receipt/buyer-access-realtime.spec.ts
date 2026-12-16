import { randomBytes } from "node:crypto"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { printedInvoiceQrUrl } from "@/modules/document-archive/invoice-printed-qr"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Buyer access tests must never connect to a database.")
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
const savedFrontend = process.env.FRONTEND_URL

beforeEach(() => {
	jest.clearAllMocks()
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
	process.env.FRONTEND_URL = "https://invoices.example.test"
})
afterAll(() => {
	if (savedSecret === undefined) delete process.env.BETTER_AUTH_SECRET
	else process.env.BETTER_AUTH_SECRET = savedSecret
	if (savedFrontend === undefined) delete process.env.FRONTEND_URL
	else process.env.FRONTEND_URL = savedFrontend
})

function fixture(invoice: Record<string, unknown> = {}) {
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
	const publish = jest.fn()
	const get = jest.fn(async () => row)
	const db = {
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => [{ companyId: "company-a", transactionDate: new Date() }],
				}),
			}),
		}),
	}
	const service = Object.assign(Object.create(SalesInvoiceOfficialReceiptService.prototype), {
		db,
		get,
		realtime: { publish },
		buyerInvoiceDocument: async () => ({ receipt: { documentNo: "INV-000005" }, template: {} }),
	}) as SalesInvoiceOfficialReceiptService
	const token = printedInvoiceQrUrl("company-a", 5, "https://invoices.example.test")!
		.split("/")
		.at(-1)!
	return { service, get, token, publish }
}

it("tells the seller's open screens when a buyer opens the invoice", async () => {
	const { service, token, publish } = fixture()
	await service.publicBuyerInvoice(token)
	expect(publish).toHaveBeenCalledTimes(1)
	expect(publish).toHaveBeenCalledWith({
		companyId: "company-a",
		moduleKey: "sales-invoices",
		collectionKey: "*",
		updatedAt: expect.any(String),
		actorId: null,
	})
	expect(JSON.stringify(publish.mock.calls)).not.toContain(token)
})

it("announces nothing when the opening could not be recorded", async () => {
	const { service, token, publish } = fixture()
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("unavailable"))
	await expect(service.publicBuyerInvoice(token)).rejects.toMatchObject({ status: 503 })
	expect(publish).not.toHaveBeenCalled()
})

it("still shows the invoice when the live update fails", async () => {
	const { service, token, publish } = fixture()
	publish.mockImplementation(() => {
		throw new Error("bus down")
	})
	await expect(service.publicBuyerInvoice(token)).resolves.toMatchObject({
		invoiceNo: "INV-000005",
	})
})

describe("the code shown beside an invoice", () => {
	it("opens without sign-in for an issued invoice", async () => {
		const { service, get } = fixture()
		const { url } = await service.printedInvoiceQr(5, "staff-1")
		expect(url).toMatch(/\/buyer-invoice\/p1_5_[\w-]{22}$/)
		expect(get).toHaveBeenCalledWith(5, "staff-1")
	})

	it.each([{ status: "draft" }, { status: "voided" }, { manualSerial: "M-1" }])(
		"has no public address for %o",
		async invoice => {
			await expect(fixture(invoice).service.printedInvoiceQr(5, "staff-1")).resolves.toEqual({
				url: null,
			})
		}
	)

	it("has no public address without a strong signing key", async () => {
		const { service } = fixture()
		process.env.BETTER_AUTH_SECRET = "weak"
		await expect(service.printedInvoiceQr(5, "staff-1")).resolves.toEqual({ url: null })
	})

	it("needs a signed-in account", async () => {
		const { service, get } = fixture()
		await expect(service.printedInvoiceQr(5, "")).rejects.toMatchObject({ status: 403 })
		expect(get).not.toHaveBeenCalled()
	})
})
