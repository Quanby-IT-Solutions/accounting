import { Logger } from "@nestjs/common"
import { chromium } from "playwright"

import { DEFAULT_RECEIPT_TEMPLATE, type ReceiptPreviewData } from "@repo/contracts/receipt-template"

import { invoicePdfFailureCode } from "./invoice-pdf-job"
import { renderInvoicePdf } from "./qlegal-invoice-pdf"

const mockGetFile = jest.fn()
jest.mock("playwright", () => ({ chromium: { launch: jest.fn() } }))
jest.mock("@/modules/s3/s3.service", () => ({
	S3Service: class {
		getFile = mockGetFile
	},
}))

const receipt = {
	companyId: "company-a",
	documentNo: "1",
	lineItems: [],
} as never as ReceiptPreviewData
const logo = {
	...DEFAULT_RECEIPT_TEMPLATE,
	logoUrl:
		"/upload/file?key=companies%2Fcompany-a%2Fprofile%2F11111111-1111-4111-8111-111111111111.png",
}
const launch = jest.mocked(chromium.launch)
const failureOf = (template = DEFAULT_RECEIPT_TEMPLATE) =>
	renderInvoicePdf(receipt, template).then(
		() => "rendered",
		error => invoicePdfFailureCode(error) ?? "unmarked"
	)

describe("RON-422: the renderer names what stopped it", () => {
	beforeEach(() => {
		jest.spyOn(Logger.prototype, "error").mockImplementation()
		launch.mockReset()
	})
	afterEach(() => jest.restoreAllMocks())

	it("a missing Chromium", async () => {
		launch.mockRejectedValue(new Error("Executable doesn't exist"))
		expect(await failureOf()).toBe("PDF_BROWSER_UNAVAILABLE")
	})
	it.each([
		["is not in storage", () => mockGetFile.mockRejectedValue({ name: "NoSuchKey" })],
		["is not an image", () => mockGetFile.mockResolvedValue(Buffer.from("%PDF-1.7"))],
	])("a company logo that %s", async (_label, setup) => {
		setup()
		expect(await failureOf(logo)).toBe("PDF_LOGO_UNREADABLE")
		expect(launch).not.toHaveBeenCalled()
	})
	it("a company logo the page may not load", async () => {
		const page = {
			route: async () => {},
			setContent: async () => {},
			evaluate: async () => {},
			locator: () => ({ evaluateAll: async () => true }),
		}
		launch.mockResolvedValue({ newPage: async () => page, close: async () => {} } as never)
		expect(await failureOf()).toBe("PDF_LOGO_BLOCKED")
	})
})
