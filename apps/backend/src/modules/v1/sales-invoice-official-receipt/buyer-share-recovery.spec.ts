import { ForbiddenException, NotFoundException, ServiceUnavailableException } from "@nestjs/common"
import { randomBytes } from "node:crypto"
import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyActor, type CurrentActor } from "@/common/security/actor-policy"
import type { V1Outputs } from "@/config/contract-types"
import type { EmailService } from "@/modules/v1/users/email.service"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Share recovery tests must never connect to a database.")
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
	() => ({ renderInvoicePdf: jest.fn(async () => Buffer.from("fixture-pdf")) }),
	{ virtual: true }
)

const now = new Date("2026-12-02T02:30:00.000Z")
const originalKey = process.env.BETTER_AUTH_SECRET
const originalFrontend = process.env.FRONTEND_URL
const fixtureFrontend = "https://invoices.example.test/register/"
const dialect = new PgDialect()

function fixture() {
	const invoice = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		status: "posted",
		postingStatus: "posted",
		paymentStatus: "unpaid",
		recordOrigin: "system_issued",
		buyerEmail: "buyer@example.test",
	} satisfies Partial<V1Outputs["salesInvoices"]["get"]>
	const links: { tokenHash: string; expiresAt: Date }[] = []
	const get = jest.fn(async () => invoice)
	const execute = jest.fn(async (_statement: SQL) => ({ rows: [] as unknown[] }))
	const sendBuyerDocument = jest.fn<
		ReturnType<EmailService["sendBuyerDocument"]>,
		Parameters<EmailService["sendBuyerDocument"]>
	>()
	const db = {
		execute,
		insert: () => ({
			values: (rows: typeof links) => ({
				returning: async () => {
					links.push(...rows)
					return links.map((row, index) => ({ ...row, id: index + 1 }))
				},
			}),
		}),
	}
	const transaction = jest.fn(async (callback: (tx: typeof db) => Promise<unknown>) => callback(db))
	const service: SalesInvoiceOfficialReceiptService = Object.create(
		SalesInvoiceOfficialReceiptService.prototype
	)
	Object.defineProperties(service, {
		db: { value: { ...db, transaction } },
		get: { value: get },
		email: { value: { sendBuyerDocument } },
		buyerInvoiceDocument: { value: async () => ({ receipt: { documentNo: "INV-000005" } }) },
	})
	return { service, links, get, execute, transaction, sendBuyerDocument }
}

function recoveryRow(links: ReturnType<typeof fixture>["links"]) {
	const evidence = jest.mocked(recordWorkspaceAudit).mock.calls[0]?.[1].newValues
	return {
		nonce: evidence?.shareNonce,
		baseUrl: evidence?.shareBaseUrl,
		invoiceNo: evidence?.shareInvoiceNo,
		linkHash: links[0]?.tokenHash,
		qrHash: links[1]?.tokenHash,
		expiresAt: links[0]?.expiresAt,
	}
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.useFakeTimers().setSystemTime(now)
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
	process.env.FRONTEND_URL = fixtureFrontend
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
	if (originalFrontend === undefined) delete process.env.FRONTEND_URL
	else process.env.FRONTEND_URL = originalFrontend
})

it("returns the originally issued URLs without storing raw credentials or writing on reveal", async () => {
	const f = fixture()
	const created = await f.service.createBuyerLink(5, "actor-a")
	expect(
		JSON.stringify([f.links, jest.mocked(recordWorkspaceAudit).mock.calls[0]?.[1]])
	).not.toContain(new URL(created.buyerUrl).pathname.split("/").at(-1))
	const row = recoveryRow(f.links)
	process.env.FRONTEND_URL = "https://new.example.test/"
	f.execute.mockResolvedValueOnce({ rows: [row] })
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toEqual(created)
	expect(f.get).toHaveBeenLastCalledWith(5, "actor-a")
	expect(f.transaction).toHaveBeenCalledTimes(1)
	expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	const query = dialect.sqlToQuery(f.execute.mock.calls[0]![0])
	expect(query.params).toEqual([5, 42, "company-a", "5", 2, "buyer-invoice-share-v1"])
	expect(query.sql).toContain("a.branch_id IS NOT DISTINCT FROM")
	expect(query.sql).toContain(
		"q.company_id = l.company_id AND q.sales_invoice_id = l.sales_invoice_id"
	)
})

it("rejects substituted bases, mismatched halves, expired shares and rotated keys", async () => {
	const f = fixture()
	await f.service.createBuyerLink(5, "actor-a")
	const row = recoveryRow(f.links)
	for (const entry of [
		{ ...row, baseUrl: "https://other.example.test/" },
		{ ...row, qrHash: row.linkHash },
		{ ...row, expiresAt: now },
	]) {
		f.execute.mockResolvedValueOnce({ rows: [entry] })
		await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toBeNull()
	}
	process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
	f.execute.mockResolvedValueOnce({ rows: [row] })
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toBeNull()
})

it("retains unrecoverable shares on installations using a placeholder key", async () => {
	const f = fixture()
	process.env.BETTER_AUTH_SECRET = "change-me-placeholder"
	const share = await f.service.createBuyerLink(5, "actor-a")
	expect(share.buyerUrl).toMatch(/\/buyer-invoice\/b1l_/)
	expect(recoveryRow(f.links).nonce).toBeUndefined()
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).resolves.toBeNull()
	expect(f.execute).not.toHaveBeenCalled()
})

it("authorizes the invoice before loading any share", async () => {
	const f = fixture()
	f.get.mockRejectedValueOnce(new NotFoundException("Invoice not found"))
	await expect(f.service.getBuyerShare(5, 42, "other-actor")).rejects.toBeInstanceOf(
		NotFoundException
	)
	expect(f.execute).not.toHaveBeenCalled()
})

it("denies reveal to viewers who can read delivery history", async () => {
	const f = fixture()
	jest.mocked(requireCompanyActor).mockResolvedValueOnce({
		id: "actor-a",
		companyId: "company-a",
		isAdmin: true,
		workspaceRole: "viewer",
	} as CurrentActor & { companyId: string })
	await expect(f.service.getBuyerShare(5, 42, "actor-a")).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.execute).not.toHaveBeenCalled()
})

it("returns a service availability error when the database cannot write new shares", async () => {
	const f = fixture()
	f.transaction.mockRejectedValueOnce(new Error("Query failed", { cause: { code: "25006" } }))
	await expect(f.service.createBuyerLink(5, "actor-a")).rejects.toBeInstanceOf(
		ServiceUnavailableException
	)
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it.each([true, false])(
	"records message content only when SMTP accepts the email (%s)",
	async accepted => {
		const f = fixture()
		f.sendBuyerDocument.mockResolvedValue(
			accepted
				? { success: true, messageId: "<recorded@example.test>", errorCategory: null }
				: { success: false, messageId: null, errorCategory: "transport" }
		)
		for (const id of [6, 7]) {
			f.execute
				.mockResolvedValueOnce({
					rows: [{ id: 5, status: "posted", recordOrigin: "system_issued" }],
				})
				.mockResolvedValueOnce({ rows: [{ id }] })
				.mockResolvedValueOnce({ rows: [] })
		}
		await expect(f.service.deliverBuyerCopy(5, "actor-a", true)).resolves.toMatchObject({
			status: accepted ? "sent" : "failed",
		})
		const [, finalRecord] = jest.mocked(recordWorkspaceAudit).mock.calls
		const evidence = finalRecord?.[1].newValues
		expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]?.[1].newValues).not.toHaveProperty(
			"messageSnapshot"
		)
		if (accepted) {
			expect(evidence?.messageSnapshot).toMatchObject({
				subject: f.sendBuyerDocument.mock.calls[0]?.[0].subject,
				attachmentName: f.sendBuyerDocument.mock.calls[0]?.[0].attachments[0]?.filename,
				body: expect.stringContaining("View or download the invoice. This link expires in 7 days."),
			})
			expect(JSON.stringify(evidence?.messageSnapshot)).not.toContain("/buyer-invoice/")
		} else expect(evidence).not.toHaveProperty("messageSnapshot")
		f.execute.mockResolvedValueOnce({
			rows: [
				{ id: 7, status: accepted ? "sent" : "failed", occurredAt: now, evidence },
				{
					id: 8,
					status: "sent",
					occurredAt: now,
					evidence: {
						...evidence,
						eventId: 8,
						messageSnapshot: {
							subject: "Invoice",
							body: "https://invoices.example.test/buyer-invoice/not-a-real-token-but-sensitive",
							attachmentName: "invoice.pdf",
						},
					},
				},
			],
		})
		const [recorded, unsafe] = await f.service.buyerDeliveryHistory(5, "actor-a")
		if (accepted) expect(recorded?.emailMessage).toEqual(evidence?.messageSnapshot)
		else expect(recorded?.emailMessage).toBeUndefined()
		expect(unsafe?.emailMessage).toBeUndefined()
	}
)
