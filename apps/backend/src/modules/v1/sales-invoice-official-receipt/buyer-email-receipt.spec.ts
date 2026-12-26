import { spawnSync } from "node:child_process"
import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { hashBuyerAccessToken } from "@repo/contracts/buyer-access-token"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Buyer email receipt tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))

const mockBuildInvoiceHtml = jest.fn<Promise<string>, []>()
const mockRenderInvoicePdf = jest.fn<Promise<Buffer>, []>()
jest.mock(
	"./qlegal-invoice-pdf.js",
	() => ({ buildInvoicePdfHtml: mockBuildInvoiceHtml, renderInvoicePdf: mockRenderInvoicePdf }),
	{ virtual: true }
)

const emailToken = `b1e_${"e".repeat(43)}`
const tokenHash = hashBuyerAccessToken(emailToken)
const invoice = {
	id: 5,
	companyId: "company-a",
	branchId: 2,
	terminalId: null,
	status: "posted",
	postingStatus: "posted",
	recordOrigin: "system_issued",
	paymentStatus: "unpaid",
}

function fixture(linkCompanyId = invoice.companyId) {
	const link = {
		id: 42,
		companyId: linkCompanyId,
		salesInvoiceId: invoice.id,
		tokenHash,
		expiresAt: new Date("2126-12-02T02:30:00.000Z"),
	}
	const db = {
		select: () => ({
			from: () => ({
				where: (condition: SQL) => ({
					limit: async () =>
						new PgDialect().sqlToQuery(condition).params[0] === link.tokenHash ? [link] : [],
				}),
			}),
		}),
		execute: async () => ({
			rows: [
				{
					snapshot: {
						receipt: { companyId: invoice.companyId, documentNo: "INV-005" },
						template: {},
					},
				},
			],
		}),
	}
	const publish = jest.fn()
	const service = Object.assign(Object.create(SalesInvoiceOfficialReceiptService.prototype), {
		db,
		get: async () => invoice,
		realtime: { publish },
	}) as SalesInvoiceOfficialReceiptService
	return { service, publish }
}

beforeEach(() => {
	jest.clearAllMocks()
	mockBuildInvoiceHtml.mockResolvedValue("<p>Issued invoice</p>")
})

it("records a validated email click when invoice rendering fails", async () => {
	const { service, publish } = fixture()
	mockBuildInvoiceHtml.mockRejectedValueOnce(new Error("render failed"))
	await expect(service.publicBuyerInvoice(emailToken)).rejects.toThrow("render failed")

	const audits = jest.mocked(recordWorkspaceAudit).mock.calls.map(([, event]) => event)
	expect(audits).toMatchObject([
		{
			companyId: "company-a",
			branchId: 2,
			userId: null,
			action: "read",
			module: "sales-invoice",
			entityName: "sales_invoice",
			entityId: "5",
		},
	])
	expect(audits[0]?.newValues).toEqual({
		accessMethod: "buyer-email-link-click",
		deliveryMode: "email",
	})
	expect(JSON.stringify(audits[0])).not.toContain(emailToken)
	expect(JSON.stringify(audits[0])).not.toContain(tokenHash)
	expect(publish).toHaveBeenCalledWith(
		expect.objectContaining({ companyId: "company-a", moduleKey: "sales-invoices" })
	)
})

it("records the email click separately before serving the invoice", async () => {
	const { service } = fixture()
	await expect(service.publicBuyerInvoice(emailToken)).resolves.toMatchObject({
		html: "<p>Issued invoice</p>",
	})

	expect(
		jest.mocked(recordWorkspaceAudit).mock.calls.map(([, event]) => event.newValues)
	).toMatchObject([
		{ accessMethod: "buyer-email-link-click", deliveryMode: "email" },
		{ accessMethod: "buyer-link", deliveryMode: "email", format: "html" },
	])
})

it("returns invoice metadata with email receipt but without recording a view", async () => {
	const { service } = fixture()
	await expect(service.publicBuyerInvoice(emailToken, true)).resolves.toMatchObject({
		invoiceNo: "INV-005",
		html: "",
	})
	expect(jest.mocked(recordWorkspaceAudit).mock.calls.map(([, event]) => event.newValues)).toEqual([
		{ accessMethod: "buyer-email-link-click", deliveryMode: "email" },
	])
	expect(mockBuildInvoiceHtml).not.toHaveBeenCalled()
})

it("records a native PDF view only after the copy can be served", async () => {
	const { service } = fixture()
	await service.publicBuyerInvoice(emailToken, true)
	mockRenderInvoicePdf.mockRejectedValueOnce(new Error("PDF render failed"))
	await expect(service.publicBuyerInvoicePdf(emailToken)).rejects.toThrow("PDF render failed")

	const audit = jest.mocked(recordWorkspaceAudit)
	expect(audit).toHaveBeenCalledTimes(1)

	mockRenderInvoicePdf.mockResolvedValueOnce(Buffer.from("synthetic invoice PDF"))
	await expect(service.publicBuyerInvoicePdf(emailToken)).resolves.toMatchObject({
		filename: "invoice-INV-005.pdf",
	})
	expect(audit.mock.calls.map(([, event]) => event.newValues)).toMatchObject([
		{ accessMethod: "buyer-email-link-click", deliveryMode: "email" },
		{ accessMethod: "buyer-link", deliveryMode: "email", format: "pdf" },
	])
})

it("does not record email receipt for missing or cross-company links", async () => {
	await expect(fixture().service.publicBuyerInvoice(`${emailToken}x`)).rejects.toMatchObject({
		status: 404,
	})
	await expect(fixture("company-b").service.publicBuyerInvoice(emailToken)).rejects.toMatchObject({
		status: 404,
	})
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	expect(mockBuildInvoiceHtml).not.toHaveBeenCalled()
})

it("keeps provider failures, sent events, email clicks and views separate in the invoice history", async () => {
	const setup = `
			CREATE TABLE invoice_delivery_events (
				id integer, company_id text, sales_invoice_id integer, status text, occurred_at timestamp
			);
			CREATE TABLE audit_logs (
				id integer, company_id text, branch_id integer, module text, entity_name text,
				entity_id text, action text, activity text, new_values jsonb, created_at timestamp
			);
			CREATE TABLE buyer_invoice_links (
				company_id text, sales_invoice_id integer, expires_at timestamp, created_at timestamp
			);
			INSERT INTO invoice_delivery_events VALUES
				(8, 'company-a', 5, 'sent', '2026-12-20 02:29:00'),
				(9, 'company-a', 6, 'sent', '2026-12-20 02:28:00');
			INSERT INTO audit_logs VALUES
				(1, 'company-a', 2, 'sales-invoice', 'sales_invoice', '5', 'read', 'email click',
				 '{"accessMethod":"buyer-email-link-click","deliveryMode":"email"}', '2026-12-20 02:30:00'),
				(2, 'company-a', 2, 'sales-invoice', 'sales_invoice', '5', 'read', 'QR view',
				 '{"accessMethod":"buyer-link","deliveryMode":"qr","format":"html"}', '2026-12-20 02:31:00'),
				(3, 'company-a', 3, 'sales-invoice', 'sales_invoice', '5', 'read', 'email click',
				 '{"accessMethod":"buyer-email-link-click","deliveryMode":"email"}', '2026-12-20 02:32:00'),
				(4, 'company-a', 2, 'sales-invoice', 'invoice_delivery_events', '8', 'create', 'sent',
				 '{"protocol":"buyer-invoice-delivery-v1","eventId":8,"attemptId":7,"channel":"smtp","messageId":"message-a","occurredAt":"2026-12-20T02:29:00Z"}', '2026-12-20 02:29:00'),
				(5, 'company-a', 2, 'sales-invoice', 'invoice_delivery_events', '8', 'update', 'bounced',
				 '{"protocol":"buyer-invoice-provider-event-v1","attemptEventId":8,"salesInvoiceId":5,"messageId":"message-a","providerEvent":"email.bounced","occurredAt":"2026-12-20T02:33:00Z"}', '2026-12-20 02:34:00'),
				(6, 'company-a', 2, 'sales-invoice', 'invoice_delivery_events', '8', 'update', 'complained',
				 '{"protocol":"buyer-invoice-provider-event-v1","attemptEventId":8,"salesInvoiceId":5,"messageId":"message-a","providerEvent":"email.complained"}', '2026-12-20 02:35:00'),
				(7, 'company-a', 3, 'sales-invoice', 'invoice_delivery_events', '8', 'update', 'failed',
				 '{"protocol":"buyer-invoice-provider-event-v1","attemptEventId":8,"salesInvoiceId":5,"messageId":"message-a","providerEvent":"email.failed"}', '2026-12-20 02:36:00');
	`
	const db = {
		execute: (statement: SQL) => {
			const query = new PgDialect().sqlToQuery(statement)
			// PGlite loads its bundled files through dynamic imports outside Jest's VM.
			const child = spawnSync(
				process.execPath,
				[
					"--input-type=module",
					"--eval",
					`
					import { readFileSync } from 'node:fs'
					import { PGlite } from '@electric-sql/pglite'
					const { setup, sql, params } = JSON.parse(readFileSync(0, 'utf8'))
					const db = new PGlite()
					try {
						await db.exec(setup)
						process.stdout.write(JSON.stringify(await db.query(sql, params)))
					} finally {
						await db.close()
					}
				`,
				],
				{ input: JSON.stringify({ setup, ...query }), encoding: "utf8" }
			)
			if (child.status !== 0) throw new Error(child.stderr || child.error?.message)
			return JSON.parse(child.stdout) as { rows: unknown[] }
		},
	}
	const service = Object.assign(Object.create(SalesInvoiceOfficialReceiptService.prototype), {
		db,
		get: async () => invoice,
	}) as SalesInvoiceOfficialReceiptService
	await expect(service.buyerDeliveryHistory(5, "staff")).resolves.toMatchObject([
		{
			id: 5,
			status: "failed",
			channel: "provider",
			attemptId: null,
			occurredAt: "2026-12-20T02:33:00.000Z",
		},
		{ id: 2, status: "accessed", channel: "qr", format: "html" },
		{ id: 1, status: "received", channel: "email-link" },
		{ id: 8, status: "sent", channel: "smtp", attemptId: 7 },
	])
})
