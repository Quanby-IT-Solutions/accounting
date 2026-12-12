import { ForbiddenException, NotFoundException, ServiceUnavailableException } from "@nestjs/common"
import { randomBytes } from "node:crypto"
import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { hashBuyerAccessToken } from "@repo/contracts/buyer-access-token"
import { buyerInvoiceLinks } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyActor, type CurrentActor } from "@/common/security/actor-policy"
import type { V1Outputs } from "@/config/contract-types"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Existing buyer share tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	...jest.requireActual("@repo/db/schema-capability"),
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 42),
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({
		buildInvoicePdfHtml: jest.fn(async () => "<p>Issued invoice</p>"),
		renderInvoicePdf: jest.fn(async () => Buffer.from("fixture-issued-pdf")),
	}),
	{ virtual: true }
)

const now = new Date("2026-12-02T02:30:00.000Z")
const expiresAt = "2026-12-05T02:30:00.000Z"
const frontend = "https://invoices.example.test/register/"
const originalKey = process.env.BETTER_AUTH_SECRET
const originalSigningKey = process.env.BUYER_SHARE_SIGNING_SECRET
const originalFrontend = process.env.FRONTEND_URL
const originalEnvironment = process.env.NODE_ENV
const dialect = new PgDialect()

beforeEach(() => {
	jest.clearAllMocks()
	jest.useFakeTimers().setSystemTime(now)
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
	delete process.env.BUYER_SHARE_SIGNING_SECRET
	process.env.FRONTEND_URL = frontend
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "actor-a",
		companyId: "company-a",
		isAdmin: true,
	} as CurrentActor & { companyId: string })
})

afterEach(() => {
	jest.useRealTimers()
	if (originalKey === undefined) delete process.env.BETTER_AUTH_SECRET
	else process.env.BETTER_AUTH_SECRET = originalKey
	if (originalSigningKey === undefined) delete process.env.BUYER_SHARE_SIGNING_SECRET
	else process.env.BUYER_SHARE_SIGNING_SECRET = originalSigningKey
	if (originalFrontend === undefined) delete process.env.FRONTEND_URL
	else process.env.FRONTEND_URL = originalFrontend
	if (originalEnvironment === undefined) delete process.env.NODE_ENV
	else process.env.NODE_ENV = originalEnvironment
})

function fixture() {
	const invoice = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		status: "posted",
		postingStatus: "posted",
		paymentStatus: "unpaid",
		recordOrigin: "system_issued",
	} satisfies Partial<V1Outputs["salesInvoices"]["get"]>
	const get = jest.fn(async (_invoiceId: number, _actorId?: string) => invoice)
	const readDocument = jest.fn(async () => ({
		receipt: { documentNo: "INV-000005" },
		template: {},
	}))
	const grant = {
		companyId: invoice.companyId,
		salesInvoiceId: invoice.id,
		expiresAt: new Date(expiresAt),
	}
	const link = {
		...grant,
		id: 72,
		tokenHash: hashBuyerAccessToken("b1l_fixture-random-legacy-link"),
	}
	const qr = {
		...grant,
		id: 76,
		tokenHash: hashBuyerAccessToken("b1q_fixture-random-legacy-qr"),
	}
	const grants = new Map([
		[link.id, link],
		[qr.id, qr],
	])
	const readShare = jest.fn(async (_statement: SQL) => ({
		rows: [
			{
				nonce: null,
				baseUrl: null,
				invoiceNo: null,
				linkId: link.id,
				linkHash: link.tokenHash,
				qrId: qr.id,
				qrHash: qr.tokenHash,
				expiresAt,
			},
		] as unknown[],
	}))
	const readGrant = jest.fn(async (condition: SQL) => {
		const query = dialect.sqlToQuery(condition)
		expect(query.sql).toContain('"buyer_invoice_links"."id"')
		const row = grants.get(Number(query.params[0]))
		return row ? [row] : []
	})
	const db = {
		execute: readShare,
		select: () => ({
			from(table: unknown) {
				expect(table).toBe(buyerInvoiceLinks)
				return { where: (condition: SQL) => ({ limit: () => readGrant(condition) }) }
			},
		}),
		insert: jest.fn(),
		transaction: jest.fn(),
	}
	const service: SalesInvoiceOfficialReceiptService = Object.create(
		SalesInvoiceOfficialReceiptService.prototype
	)
	Object.defineProperties(service, {
		db: { value: db },
		get: { value: get },
		buyerInvoiceDocument: { value: readDocument },
	})
	return { service, db, get, grants, qr, readShare, readGrant, readDocument }
}

function tokenFrom(url: string) {
	return new URL(url).pathname.split("/").at(-1)!
}

it("reveals the same active paired share twice without creating or extending grants", async () => {
	const f = fixture()
	const first = await f.service.getBuyerShare(5, 42, "actor-a")
	jest.setSystemTime(new Date("2026-12-03T02:30:00.000Z"))
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toEqual(first)
	expect(first).toMatchObject({
		buyerUrl: expect.stringMatching(
			/^https:\/\/invoices\.example\.test\/register\/buyer-invoice\/b2l_72_[A-Za-z0-9_-]{43}$/
		),
		buyerQrUrl: expect.stringMatching(
			/^https:\/\/invoices\.example\.test\/register\/buyer-invoice\/b2q_76_[A-Za-z0-9_-]{43}$/
		),
		expiresAt,
		invoiceNo: "INV-000005",
	})
	const query = dialect.sqlToQuery(f.readShare.mock.calls[0]![0])
	expect(query.params).toEqual(
		expect.arrayContaining([5, 42, "company-a", "5", 2, "buyer-invoice-share-v1"])
	)
	expect(query.sql).toContain("a.branch_id IS NOT DISTINCT FROM")
	expect(query.sql).toContain(
		"q.company_id = l.company_id AND q.sales_invoice_id = l.sales_invoice_id"
	)
	expect(query.sql).toContain("q.expires_at = l.expires_at AND q.id <> l.id")
	expect(f.db.insert).not.toHaveBeenCalled()
	expect(f.db.transaction).not.toHaveBeenCalled()
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("opens the invoice and PDF while auditing the original grant IDs and delivery modes", async () => {
	const f = fixture()
	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	await expect(f.service.publicBuyerInvoice(tokenFrom(share!.buyerQrUrl!))).resolves.toEqual({
		invoiceNo: "INV-000005",
		expiresAt,
		html: "<p>Issued invoice</p>",
	})
	await expect(f.service.publicBuyerInvoicePdf(tokenFrom(share!.buyerUrl))).resolves.toEqual({
		filename: "invoice-INV-000005.pdf",
		pdfBase64: Buffer.from("fixture-issued-pdf").toString("base64"),
	})
	const audits = jest.mocked(recordWorkspaceAudit).mock.calls.map(([, audit]) => audit)
	expect(audits).toMatchObject([
		{
			companyId: "company-a",
			branchId: 2,
			entityId: "5",
			action: "read",
			newValues: {
				accessMethod: "buyer-link",
				deliveryMode: "qr",
				buyerLinkId: 76,
				format: "html",
			},
		},
		{
			companyId: "company-a",
			branchId: 2,
			entityId: "5",
			action: "read",
			newValues: {
				accessMethod: "buyer-link",
				deliveryMode: "link",
				buyerLinkId: 72,
				format: "pdf",
			},
		},
	])
	expect(f.db.insert).not.toHaveBeenCalled()
	expect(f.db.transaction).not.toHaveBeenCalled()
})

it.each([
	[frontend, "http://localhost:3001"],
	["http://localhost:33101", "http://localhost:33101"],
])("reopens with the dedicated key in development at %s", async (configured, expectedOrigin) => {
	process.env.NODE_ENV = "development"
	process.env.FRONTEND_URL = configured
	process.env.BETTER_AUTH_SECRET = "change-me-placeholder"
	process.env.BUYER_SHARE_SIGNING_SECRET = randomBytes(32).toString("base64url")
	const f = fixture()
	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	const url = new URL(share!.buyerQrUrl!)
	expect(url.origin).toBe(expectedOrigin)
	await expect(f.service.publicBuyerInvoice(tokenFrom(url.href))).resolves.toMatchObject({
		invoiceNo: "INV-000005",
		expiresAt,
	})
	expect(f.db.insert).not.toHaveBeenCalled()
})

it("rejects signature, mode and row substitutions before opening or auditing the invoice", async () => {
	const f = fixture()
	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	const token = tokenFrom(share!.buyerQrUrl!)
	for (const invalid of [
		token.replace(/.$/, last => (last === "A" ? "B" : "A")),
		token.replace(/^b2q_/, "b2l_"),
		token.replace(/^b2q_76_/, "b2q_72_"),
	]) {
		await expect(f.service.publicBuyerInvoice(invalid)).rejects.toBeInstanceOf(NotFoundException)
	}
	expect(f.readDocument).toHaveBeenCalledTimes(1)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("withholds the invoice if the required access audit cannot be recorded", async () => {
	const f = fixture()
	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("Audit unavailable"))
	await expect(f.service.publicBuyerInvoice(tokenFrom(share!.buyerQrUrl!))).rejects.toBeInstanceOf(
		ServiceUnavailableException
	)
})

it("rejects a deleted grant, a changed backing row and the original expiry", async () => {
	const f = fixture()
	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	const token = tokenFrom(share!.buyerQrUrl!)
	f.grants.delete(f.qr.id)
	await expect(f.service.publicBuyerInvoice(token)).rejects.toBeInstanceOf(NotFoundException)
	f.grants.set(f.qr.id, { ...f.qr, tokenHash: hashBuyerAccessToken("replacement-grant") })
	await expect(f.service.publicBuyerInvoice(token)).rejects.toBeInstanceOf(NotFoundException)
	f.grants.set(f.qr.id, f.qr)
	jest.setSystemTime(new Date(expiresAt))
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toBeNull()
	await expect(f.service.publicBuyerInvoice(token)).rejects.toBeInstanceOf(NotFoundException)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("requires scoped staff access to reveal and an eligible same-company invoice to open", async () => {
	const f = fixture()
	f.get.mockRejectedValueOnce(new NotFoundException("Foreign invoice"))
	await expect(f.service.getBuyerShare(5, 42, "foreign-actor")).rejects.toBeInstanceOf(
		NotFoundException
	)
	jest.mocked(requireCompanyActor).mockResolvedValueOnce({
		id: "viewer",
		companyId: "company-a",
		isAdmin: false,
		workspaceRole: "viewer",
	} as CurrentActor & { companyId: string })
	await expect(f.service.getBuyerShare(5, 42, "viewer")).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.readShare).not.toHaveBeenCalled()
	f.readShare.mockResolvedValueOnce({ rows: [] })
	await expect(f.service.getBuyerShare(5, 52, "actor-a")).resolves.toBeNull()

	const share = await f.service.getBuyerShare(5, 42, "actor-a")
	const invoice = await f.get(5, "actor-a")
	f.get.mockResolvedValueOnce({ ...invoice, companyId: "company-b" })
	await expect(f.service.publicBuyerInvoice(tokenFrom(share!.buyerQrUrl!))).rejects.toBeInstanceOf(
		NotFoundException
	)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})
