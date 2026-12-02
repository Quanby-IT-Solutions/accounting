import { ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { hashBuyerAccessToken } from "@repo/contracts/buyer-access-token"
import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"
import { buyerInvoiceLinks, invoiceDeliveryEvents } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Buyer sharing tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => undefined),
}))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({
		buildInvoicePdfHtml: jest.fn(async (receipt, template) =>
			JSON.stringify({ receipt, template })
		),
		renderInvoicePdf: jest.fn(async (receipt, template) =>
			Buffer.from(JSON.stringify({ receipt, template }))
		),
	}),
	{ virtual: true }
)

type Row = Record<string, any>
const now = new Date("2026-12-02T02:30:00.000Z")
const expiresAt = "2026-12-09T02:30:00.000Z"
const originalFrontend = process.env.FRONTEND_URL
const originalEnvironment = process.env.NODE_ENV

function fixture() {
	const invoice: Row = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		invoiceNo: "BR002-000005",
		receiptNo: "BR002-000005",
		primaryDocumentNo: "BR002-000005",
		status: "posted",
		postingStatus: "posted",
		recordOrigin: "system_issued",
		paymentStatus: "unpaid",
		customerId: null,
		buyerEmail: "buyer@example.test",
	}
	const receipt = Object.freeze({
		companyId: "company-a",
		documentNo: "BR002-000005",
		sellerAddress: "Captured branch address",
		isDraft: false,
	})
	const template = Object.freeze({
		...DEFAULT_RECEIPT_TEMPLATE,
		sellerAddress: "Captured branch address",
	})
	const links: Row[] = []
	const deliveries: Row[] = []
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const sendBuyerDocument = jest.fn(async (document: Row) => ({ success: Boolean(document.to) }))
	const db = {
		insert: (table: unknown) => ({
			values: async (value: Row) => {
				if (table === buyerInvoiceLinks) links.push({ id: links.length + 1, ...value })
				else if (table === invoiceDeliveryEvents) deliveries.push(value)
				else throw new Error("Unexpected database insert")
			},
		}),
		select: jest.fn(() => {
			let hash: unknown
			return {
				from: (table: unknown) => {
					expect(table).toBe(buyerInvoiceLinks)
					return {
						where: (condition: any) => {
							hash = new PgDialect().sqlToQuery(condition).params[0]
							return { limit: async () => links.filter(link => link.tokenHash === hash) }
						},
					}
				},
			}
		}),
		execute: jest.fn(async (statement: any) => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query)
			if (query.sql.includes("FROM sales_invoice WHERE") && query.sql.includes("FOR UPDATE"))
				return { rows: [invoice] }
			if (query.sql.includes("INSERT INTO invoice_delivery_events")) {
				const [companyId, salesInvoiceId, status, occurredAt] = query.params
				const event = { id: deliveries.length + 1, companyId, salesInvoiceId, status, occurredAt }
				deliveries.push(event)
				return { rows: [{ id: event.id }] }
			}
			if (query.sql.includes("SELECT snapshot"))
				return { rows: [{ snapshot: { receipt, template } }] }
			if (query.sql.includes("UPDATE sales_invoice")) return { rows: [] }
			throw new Error(`Unexpected query: ${query.sql}`)
		}),
	}
	const database = {
		...db,
		transaction: async (work: (tx: typeof db) => Promise<unknown>) => work(db),
	}
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	Object.defineProperty(service, "db", { value: database })
	Object.defineProperty(service, "email", { value: { sendBuyerDocument } })
	service.getInvoiceRow = jest.fn(async () => invoice)
	service.hydrateInvoices = jest.fn(async () => [invoice])
	service.preview = jest.fn(async () => {
		throw new Error("Frozen issuance identity must not be replaced")
	})
	jest.mocked(requireCompanyActor).mockResolvedValue({ companyId: "company-a" } as never)
	return { service, invoice, links, deliveries, queries, db, sendBuyerDocument, receipt, template }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.useFakeTimers().setSystemTime(now)
	process.env.FRONTEND_URL = "https://invoices.example.test/application///"
	process.env.NODE_ENV = "test"
})
afterEach(() => {
	jest.useRealTimers()
	if (originalFrontend === undefined) delete process.env.FRONTEND_URL
	else process.env.FRONTEND_URL = originalFrontend
	if (originalEnvironment === undefined) delete process.env.NODE_ENV
	else process.env.NODE_ENV = originalEnvironment
})

describe("email-independent buyer invoice sharing", () => {
	it("creates a canonical seven-day link with no buyer email or SMTP dependency, storing only its hash", async () => {
		const f = fixture()
		f.invoice.buyerEmail = null
		const share = await f.service.createBuyerLink(5, "actor-a")
		const url = new URL(share.buyerUrl)
		const token = url.pathname.split("/").at(-1)!
		expect(url.origin).toBe("https://invoices.example.test")
		expect(url.pathname).toBe(`/application/buyer-invoice/${token}`)
		expect(share).toMatchObject({ expiresAt, invoiceNo: "BR002-000005" })
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
		expect(f.links).toEqual([
			{
				id: 1,
				companyId: "company-a",
				salesInvoiceId: 5,
				tokenHash: hashBuyerAccessToken(token),
				expiresAt: new Date(expiresAt),
			},
		])
		expect(JSON.stringify(f.links)).not.toContain(token)
		expect(f.sendBuyerDocument).not.toHaveBeenCalled()
		expect(f.queries.every(query => query.sql.includes("SELECT snapshot"))).toBe(true)
		expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
		const audit = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(audit).toMatchObject({
			companyId: "company-a",
			userId: "actor-a",
			entityId: "5",
			newValues: { expiresAt },
		})
		expect(JSON.stringify(audit)).not.toContain(token)
		expect(JSON.stringify(audit)).not.toContain(share.buyerUrl)
	})

	it("returns and audits the frozen issued number even when a legacy current row differs", async () => {
		const f = fixture()
		f.invoice.invoiceNo = "OLD-RENUMBER-BUG-000009"
		f.invoice.receiptNo = "OLD-RENUMBER-BUG-000009"
		const share = await f.service.createBuyerLink(5, "actor-a")
		expect(share.invoiceNo).toBe("BR002-000005")
		expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]![1].activity).toContain("BR002-000005")
		expect(f.invoice.invoiceNo).toBe("OLD-RENUMBER-BUG-000009")
		expect(f.service.preview).not.toHaveBeenCalled()
	})

	it.each(["posted", "paid", "partially_paid"])(
		"shares an issued invoice in %s status",
		async status => {
			const f = fixture()
			f.invoice.status = status
			await expect(f.service.createBuyerLink(5, "actor-a")).resolves.toHaveProperty("buyerUrl")
		}
	)

	it.each([
		{ status: "draft" },
		{ status: "voided" },
		{ status: "refunded" },
		{ status: "cancelled" },
		{ recordOrigin: "historical" },
		{ paymentStatus: "unconfirmed" },
		{ postingStatus: "not_posted" },
	])("rejects unissued or ineligible invoice %j before minting a token", async fields => {
		const f = fixture()
		Object.assign(f.invoice, fields)
		await expect(f.service.createBuyerLink(5, "actor-a")).rejects.toThrow(
			"Only issued, confirmed system invoices"
		)
		expect(f.links).toEqual([])
	})

	it("requires the authenticated actor and enforces the existing company workspace check", async () => {
		const f = fixture()
		await expect(f.service.createBuyerLink(5, "")).rejects.toThrow("authenticated account")
		jest.mocked(requireCompanyActor).mockResolvedValue({ companyId: "company-b" } as never)
		await expect(f.service.createBuyerLink(5, "other-actor")).rejects.toThrow(
			"not found in this company workspace"
		)
		jest
			.mocked(requireCompanyActor)
			.mockRejectedValue(new ForbiddenException("Account unavailable"))
		await expect(f.service.createBuyerLink(5, "blocked-actor")).rejects.toThrow(
			"Account unavailable"
		)
		expect(f.links).toEqual([])
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	})

	it.each([
		// eslint-disable-next-line no-script-url -- Intentionally invalid configured URL; it is never executed.
		"javascript:alert(1)",
		"ftp://example.test",
		"https://user:pass@example.test/app",
		"https://example.test/app#fragment",
		"https://example.test/app?credential=value",
	])("rejects invalid FRONTEND_URL %s without persisting a token", async url => {
		const f = fixture()
		process.env.FRONTEND_URL = url
		await expect(f.service.createBuyerLink(5, "actor-a")).rejects.toThrow("FRONTEND_URL")
		expect(f.links).toEqual([])
	})

	it("permits the development localhost fallback but requires configuration in production", async () => {
		const f = fixture()
		delete process.env.FRONTEND_URL
		await expect(f.service.createBuyerLink(5, "actor-a")).resolves.toMatchObject({
			buyerUrl: expect.stringMatching(/^http:\/\/localhost:3001\/buyer-invoice\//),
		})
		process.env.NODE_ENV = "production"
		await expect(f.service.createBuyerLink(5, "actor-a")).rejects.toThrow("Configure FRONTEND_URL")
		expect(f.links).toHaveLength(1)
	})

	it("email delivery reuses the same hash-only link allocation and frozen invoice document", async () => {
		const f = fixture()
		await expect(f.service.deliverBuyerCopy(5, "actor-a")).resolves.toEqual({
			status: "sent",
			expiresAt,
		})
		expect(f.links).toHaveLength(1)
		expect(f.sendBuyerDocument).toHaveBeenCalledTimes(1)
		const delivery = f.sendBuyerDocument.mock.calls[0]![0] as Row
		const link = delivery.html.match(/href="([^"]+)"/)![1]
		const token = new URL(link).pathname.split("/").at(-1)!
		expect(link).toContain("/application/buyer-invoice/")
		expect(f.links[0]!.tokenHash).toBe(hashBuyerAccessToken(token))
		expect(JSON.parse(delivery.attachments[0].content.toString()).receipt).toEqual(f.receipt)
		expect(f.service.preview).not.toHaveBeenCalled()
	})
})

describe("anonymous buyer view and PDF", () => {
	async function issuedLink(f: ReturnType<typeof fixture>) {
		const share = await f.service.createBuyerLink(5, "actor-a")
		jest.mocked(requireCompanyActor).mockClear()
		f.db.execute.mockClear()
		return new URL(share.buyerUrl).pathname.split("/").at(-1)!
	}

	it.each(["publicBuyerInvoice", "publicBuyerInvoicePdf"])(
		"%s needs no buyer account and renders the frozen issued identity",
		async method => {
			const f = fixture()
			const token = await issuedLink(f)
			const result = await f.service[method](token)
			const rendered =
				method === "publicBuyerInvoice"
					? JSON.parse(result.html)
					: JSON.parse(Buffer.from(result.pdfBase64, "base64").toString())
			expect(rendered.receipt).toEqual(f.receipt)
			expect(rendered.template).toEqual(f.template)
			expect(requireCompanyActor).not.toHaveBeenCalled()
			expect(f.service.preview).not.toHaveBeenCalled()
		}
	)

	it.each(["publicBuyerInvoice", "publicBuyerInvoicePdf"])(
		"%s rejects expired, altered, cross-company and draft tokens",
		async method => {
			const f = fixture()
			const token = await issuedLink(f)
			f.links[0]!.expiresAt = new Date(now)
			await expect(f.service[method](token)).rejects.toMatchObject({ status: 404 })
			f.links[0]!.expiresAt = new Date(expiresAt)
			await expect(f.service[method](`${token.slice(0, -1)}!`)).rejects.toMatchObject({
				status: 404,
			})
			f.links[0]!.companyId = "company-b"
			await expect(f.service[method](token)).rejects.toMatchObject({ status: 404 })
			f.links[0]!.companyId = "company-a"
			f.invoice.status = "draft"
			await expect(f.service[method](token)).rejects.toMatchObject({ status: 404 })
			expect(f.db.execute).not.toHaveBeenCalled()
			expect(requireCompanyActor).not.toHaveBeenCalled()
		}
	)

	it.each([
		{ status: "voided" },
		{ status: "refunded" },
		{ status: "cancelled" },
		{ recordOrigin: "historical" },
		{ paymentStatus: "unconfirmed" },
	])("rejects a previously issued link after the invoice becomes ineligible %j", async fields => {
		const f = fixture()
		const token = await issuedLink(f)
		Object.assign(f.invoice, fields)
		await expect(f.service.publicBuyerInvoice(token)).rejects.toMatchObject({ status: 404 })
		await expect(f.service.publicBuyerInvoicePdf(token)).rejects.toMatchObject({ status: 404 })
	})
})
