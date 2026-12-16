import { ForbiddenException } from "@nestjs/common"
import { createHash } from "node:crypto"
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
	recordWorkspaceAudit: jest.fn(async () => 1),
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
// Buyer links do not expire (owner, 2026-12-17): the stored date is 100 years ahead.
const expiresAt = "2126-12-03T02:30:00.000Z"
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
			values: (input: Row | Row[]) => {
				const values = Array.isArray(input) ? input : [input]
				if (table === buyerInvoiceLinks) {
					const inserted = values.map((value, index) => ({
						id: links.length + index + 1,
						...value,
					}))
					links.push(...inserted)
					return { returning: async () => inserted }
				} else if (table === invoiceDeliveryEvents) deliveries.push(...values)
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
		transaction: async (work: (tx: typeof db) => Promise<unknown>) => {
			const linkCount = links.length
			try {
				return await work(db)
			} catch (error) {
				links.length = linkCount
				throw error
			}
		},
	}
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	Object.defineProperty(service, "db", { value: database })
	Object.defineProperty(service, "email", { value: { sendBuyerDocument } })
	service.getInvoiceRow = jest.fn(async () => invoice)
	service.hydrateInvoices = jest.fn(async () => [invoice])
	service.preview = jest.fn(async () => {
		throw new Error("Frozen issuance identity must not be replaced")
	})
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ companyId: "company-a", isAdmin: true } as never)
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

describe("buyer invoice delivery history", () => {
	it("returns scoped buyer document accesses alongside SMTP events in time order", async () => {
		const f = fixture()
		const emailTime = "2026-12-02T02:31:00.000Z"
		const accessTime = "2026-12-02T02:32:00.000Z"
		f.db.execute.mockImplementationOnce(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			expect(query.params).toEqual(["company-a", 5])
			return {
				rows: [
					{
						id: 2,
						status: "sent",
						occurredAt: new Date("2026-12-02T10:31:00.000Z"),
						evidence: {
							eventId: 2,
							attemptId: 1,
							protocol: "buyer-invoice-delivery-v1",
							channel: "smtp",
							occurredAt: emailTime,
							recipient: "buyer@example.test",
							messageId: "<smtp-message@example.test>",
						},
					},
					{ id: 1, status: "pending", occurredAt: new Date(emailTime), evidence: null },
				],
			}
		})
		f.db.execute.mockImplementationOnce(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			expect(query.params).toEqual(["company-a", "5", 2, "buyer-invoice-share-v1"])
			expect(query.sql).toContain("a.new_values->>'accessMethod' = 'buyer-link'")
			expect(query.sql).toContain("PARTITION BY channel")
			expect(query.sql).toContain("WHERE channel_position <= 100")
			expect(query.sql).toContain('min("occurredAt") OVER (PARTITION BY channel)')
			expect(query.sql).toContain("GROUP BY share_id, channel")
			return {
				rows: [
					{
						id: 4,
						status: "accessed",
						channel: "qr",
						format: "pdf",
						occurredAt: accessTime,
						token: "private",
						firstOpenedAt: now,
					},
					{ id: 3, status: "accessed", channel: "link", format: "html", occurredAt: accessTime },
					{ id: 2, status: "accessed", channel: "email-link", format: "html", occurredAt: now },
					{ id: 1, status: "accessed", channel: "link-or-qr", format: null, occurredAt: now },
				],
			}
		})
		const history = await f.service.buyerDeliveryHistory(5, "actor-a")
		expect(history.map(({ channel }: Row) => channel)).toEqual([
			"qr",
			"link",
			"smtp",
			"unknown",
			"email-link",
			"link-or-qr",
		])
		expect(history[0]).toEqual({
			id: 4,
			status: "accessed",
			occurredAt: accessTime,
			channel: "qr",
			format: "pdf",
			firstOpenedAt: now.toISOString(),
			attemptId: null,
			recipient: null,
			messageId: null,
			errorCategory: null,
		})
		expect(history[2]).toMatchObject({
			id: 2,
			status: "sent",
			occurredAt: emailTime,
			recipient: "buyer@example.test",
			messageId: "<smtp-message@example.test>",
		})
		expect(history[5]).not.toHaveProperty("format")
	})

	it("uses the stored time when SMTP timestamp evidence is malformed or not attributed", async () => {
		const f = fixture()
		const storedTime = "2026-12-02T02:31:00.000Z"
		const proof = { protocol: "buyer-invoice-delivery-v1", channel: "smtp", attemptId: 1 }
		f.db.execute
			.mockResolvedValueOnce({
				rows: [
					{
						id: 2,
						status: "sent",
						occurredAt: storedTime,
						evidence: { ...proof, eventId: 2, occurredAt: "2026-12-02T10:31:00" },
					},
					{
						id: 1,
						status: "pending",
						occurredAt: storedTime,
						evidence: { ...proof, eventId: 10, occurredAt: "2026-12-02T10:31:00.000Z" },
					},
				],
			})
			.mockResolvedValueOnce({ rows: [] })
		const history = await f.service.buyerDeliveryHistory(5, "actor-a")
		expect(history).toMatchObject([
			{ id: 2, channel: "smtp", occurredAt: storedTime },
			{ id: 1, channel: "unknown", occurredAt: storedTime },
		])
	})

	it("returns independent creation and first-open evidence for each share", async () => {
		const f = fixture()
		const createdAt = "2026-12-02T02:31:00.000Z"
		const firstOpenedAt = "2026-12-02T02:32:00.000Z"
		f.db.execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
			rows: [
				{
					id: 3,
					status: "created",
					channel: "link",
					occurredAt: createdAt,
					tracksShare: true,
					firstOpenedAt,
				},
				{
					id: 3,
					status: "created",
					channel: "qr",
					occurredAt: createdAt,
					tracksShare: true,
					firstOpenedAt: null,
				},
				{
					id: 2,
					status: "created",
					channel: "link",
					occurredAt: now,
					tracksShare: false,
					firstOpenedAt: null,
				},
			],
		})
		const [link, qr, olderLink] = await f.service.buyerDeliveryHistory(5, "actor-a")
		expect(link).toMatchObject({
			status: "created",
			channel: "link",
			occurredAt: createdAt,
			firstOpenedAt,
		})
		expect(qr).toMatchObject({
			status: "created",
			channel: "qr",
			occurredAt: createdAt,
			firstOpenedAt: null,
		})
		expect(olderLink).not.toHaveProperty("firstOpenedAt")
	})
})

describe("email-independent buyer invoice sharing", () => {
	it("creates a canonical link that does not expire with no buyer email or SMTP dependency, storing only its hash", async () => {
		const f = fixture()
		f.invoice.buyerEmail = null
		const share = await f.service.createBuyerLink(5, "actor-a")
		const url = new URL(share.buyerUrl)
		const token = url.pathname.split("/").at(-1)!
		const qrUrl = new URL(share.buyerQrUrl)
		const qrToken = qrUrl.pathname.split("/").at(-1)!
		expect(url.origin).toBe("https://invoices.example.test")
		expect(url.pathname).toBe(`/application/buyer-invoice/${token}`)
		expect(share).toMatchObject({ expiresAt, invoiceNo: "BR002-000005" })
		expect(token).toMatch(/^b1l_[A-Za-z0-9_-]{43}$/)
		expect(qrUrl.origin).toBe(url.origin)
		expect(qrUrl.pathname).toBe(`/application/buyer-invoice/${qrToken}`)
		expect(qrToken).toMatch(/^b1q_[A-Za-z0-9_-]{43}$/)
		expect(f.links).toEqual([
			{
				id: 1,
				companyId: "company-a",
				salesInvoiceId: 5,
				tokenHash: hashBuyerAccessToken(token),
				expiresAt: new Date(expiresAt),
			},
			{
				id: 2,
				companyId: "company-a",
				salesInvoiceId: 5,
				tokenHash: hashBuyerAccessToken(qrToken),
				expiresAt: new Date(expiresAt),
			},
		])
		expect(JSON.stringify(f.links)).not.toContain(token)
		expect(JSON.stringify(f.links)).not.toContain(qrToken)
		expect(f.sendBuyerDocument).not.toHaveBeenCalled()
		expect(f.queries.every(query => query.sql.includes("SELECT snapshot"))).toBe(true)
		expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
		const audit = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(audit).toMatchObject({
			companyId: "company-a",
			userId: "actor-a",
			entityId: "5",
			createdAt: now,
			newValues: { protocol: "buyer-invoice-share-v1", linkId: 1, qrId: 2, expiresAt },
		})
		expect(JSON.stringify(audit)).not.toContain(token)
		expect(JSON.stringify(audit)).not.toContain(share.buyerUrl)
		expect(JSON.stringify(audit)).not.toContain(share.buyerQrUrl)
	})

	it("rolls back both shares if the creation audit cannot be recorded", async () => {
		const f = fixture()
		jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(null)
		await expect(f.service.createBuyerLink(5, "actor-a")).rejects.toThrow(
			"Buyer sharing could not be recorded."
		)
		expect(f.links).toHaveLength(0)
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
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ companyId: "company-b", isAdmin: true } as never)
		await expect(f.service.createBuyerLink(5, "other-actor")).rejects.toThrow(
			"not found in this company and branch workspace"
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
		expect(f.links).toHaveLength(2)
	})

	it("email delivery reuses the same hash-only link allocation and frozen invoice document", async () => {
		const f = fixture()
		await expect(f.service.deliverBuyerCopy(5, "actor-a")).resolves.toEqual({
			status: "sent",
			expiresAt,
		})
		expect(f.links).toHaveLength(1)
		expect(f.sendBuyerDocument).toHaveBeenCalledTimes(1)
		const eventWrites = f.queries.filter(query =>
			query.sql.includes("INSERT INTO invoice_delivery_events")
		)
		const summaryWrites = f.queries.filter(query => query.sql.includes("buyer_delivery_at ="))
		expect(eventWrites).toHaveLength(2)
		expect(summaryWrites).toHaveLength(2)
		for (const write of eventWrites) {
			expect(write.sql).toContain("$4::timestamptz AT TIME ZONE 'UTC'")
			expect(write.params[3]).toBe(now.toISOString())
		}
		for (const write of summaryWrites) {
			expect(write.sql).toContain("buyer_delivery_at = $2::timestamptz AT TIME ZONE 'UTC'")
			expect(write.params[1]).toBe(now.toISOString())
		}
		const delivery = f.sendBuyerDocument.mock.calls[0]![0] as Row
		const link = delivery.html.match(/href="([^"]+)"/)![1]
		const token = new URL(link).pathname.split("/").at(-1)!
		expect(link).toContain("/application/buyer-invoice/")
		expect(token).toMatch(/^b1e_[A-Za-z0-9_-]{43}$/)
		expect(f.links[0]!.tokenHash).toBe(hashBuyerAccessToken(token))
		expect(JSON.parse(delivery.attachments[0].content.toString()).receipt).toEqual(f.receipt)
		expect(f.service.preview).not.toHaveBeenCalled()
		await f.service.publicBuyerInvoice(token)
		expect(jest.mocked(recordWorkspaceAudit).mock.lastCall?.[1].newValues).toMatchObject({
			accessMethod: "buyer-link",
			deliveryMode: "email",
		})
	})
})

describe("anonymous buyer view and PDF", () => {
	async function issuedLink(f: ReturnType<typeof fixture>) {
		const token = "synthetic-buyer-access-test-0001"
		f.links.push({
			companyId: "company-a",
			salesInvoiceId: 5,
			tokenHash: hashBuyerAccessToken(token),
			expiresAt: new Date(expiresAt),
		})
		jest.mocked(requireCompanyActor).mockClear()
		jest.mocked(recordWorkspaceAudit).mockClear()
		f.db.execute.mockClear()
		return token
	}

	it("records distinct modes for the buyer link and QR, and rejects mode changes to a token", async () => {
		const f = fixture()
		const { buyerUrl, buyerQrUrl } = await f.service.createBuyerLink(5, "actor-a")
		const linkToken = new URL(buyerUrl).pathname.split("/").at(-1)!
		const qrToken = new URL(buyerQrUrl).pathname.split("/").at(-1)!
		await f.service.publicBuyerInvoice(linkToken)
		expect(jest.mocked(recordWorkspaceAudit).mock.lastCall?.[1].newValues).toMatchObject({
			accessMethod: "buyer-link",
			deliveryMode: "link",
			buyerLinkId: 1,
			format: "html",
		})
		await f.service.publicBuyerInvoicePdf(qrToken)
		expect(jest.mocked(recordWorkspaceAudit).mock.lastCall?.[1].newValues).toMatchObject({
			accessMethod: "buyer-link",
			deliveryMode: "qr",
			buyerLinkId: 2,
			format: "pdf",
		})
		const auditCount = jest.mocked(recordWorkspaceAudit).mock.calls.length
		await expect(
			f.service.publicBuyerInvoice(linkToken.replace("b1l_", "b1q_"))
		).rejects.toMatchObject({
			status: 404,
		})
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(auditCount)
	})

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
			const format = method === "publicBuyerInvoice" ? "html" : "pdf"
			const bytes =
				format === "html" ? Buffer.from(result.html) : Buffer.from(result.pdfBase64, "base64")
			expect(recordWorkspaceAudit).toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({
					companyId: "company-a",
					branchId: 2,
					userId: null,
					action: "read",
					entityName: "sales_invoice",
					entityId: "5",
					newValues: {
						accessMethod: "buyer-link",
						format,
						byteSize: bytes.length,
						sha256: createHash("sha256").update(bytes).digest("hex"),
					},
				})
			)
			const proof = JSON.stringify(jest.mocked(recordWorkspaceAudit).mock.calls[0]?.[1])
			expect(proof).not.toContain(token)
			expect(proof).not.toContain(hashBuyerAccessToken(token))
			expect(proof).not.toContain(f.invoice.buyerEmail)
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
			expect(recordWorkspaceAudit).not.toHaveBeenCalled()
		}
	)

	it("withholds buyer content when the access proof cannot be stored", async () => {
		const f = fixture()
		const token = await issuedLink(f)
		jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("private database error"))
		await expect(f.service.publicBuyerInvoice(token)).rejects.toMatchObject({
			status: 503,
			message: expect.not.stringContaining("private database error"),
		})
	})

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
