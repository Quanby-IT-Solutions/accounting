import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Buyer email link tests must never connect to a database.")
	}),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

const originalEnvironment = process.env
const invoice = {
	id: 5,
	companyId: "company-a",
	branchId: 2,
	status: "posted",
	recordOrigin: "system_issued",
	postingStatus: "posted",
	paymentStatus: "unpaid",
}

function fixture() {
	const db = {
		insert: () => ({
			values: (rows: object | object[]) => ({
				returning: async () =>
					(Array.isArray(rows) ? rows : [rows]).map((row, index) => ({ id: index + 1, ...row })),
			}),
		}),
		transaction: (work: (tx: unknown) => unknown) => work(db),
	}
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	Object.defineProperty(service, "db", { value: db })
	service.buyerInvoiceDocument = async () => ({ receipt: { documentNo: "BR002-000005" } })
	return service
}

describe("buyer invoice links", () => {
	beforeEach(() => {
		process.env = {
			...originalEnvironment,
			EMAIL_LINK_URL: "https://invoices.ph",
			FRONTEND_URL: "http://localhost:3001",
		}
	})
	afterEach(() => {
		process.env = originalEnvironment
	})

	it("sends buyers to the email link site", async () => {
		const share = await fixture().issueBuyerLink(invoice, "email", "actor-a")
		expect(share.buyerUrl).toMatch(/^https:\/\/invoices\.ph\/buyer-invoice\/b1e_/)
	})

	it("uses FRONTEND_URL for the emailed link when the setting is unset", async () => {
		delete process.env.EMAIL_LINK_URL
		const share = await fixture().issueBuyerLink(invoice, "email", "actor-a")
		expect(share.buyerUrl).toMatch(/^http:\/\/localhost:3001\/buyer-invoice\/b1e_/)
	})

	it("keeps copied links and QR codes on FRONTEND_URL", async () => {
		const share = await fixture().issueBuyerLink(invoice, "link", "actor-a")
		expect(share.buyerUrl).toMatch(/^http:\/\/localhost:3001\//)
		expect(share.buyerQrUrl).toMatch(/^http:\/\/localhost:3001\//)
	})
})
