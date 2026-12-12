import { BadRequestException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { auditLogs } from "@repo/db/schema"

import { requireCompanyActor, type CurrentActor } from "@/common/security/actor-policy"
import type { BuyerDocumentSendResult } from "@/modules/v1/users/email.service"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Delivery tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true })),
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
const renderPdf = jest.fn(async () => Buffer.from("mocked-pdf"))
jest.mock("./qlegal-invoice-pdf.js", () => ({ renderInvoicePdf: () => renderPdf() }), {
	virtual: true,
})

type Row = Record<string, any>
const deliveryActor = {
	id: "actor-a",
	companyId: "company-a",
	branchId: 2,
	name: "Invoice Accountant",
	email: "accountant@example.test",
	role: "accountant",
	isAdmin: false,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
} satisfies CurrentActor & { companyId: string }
const otherActor = { ...deliveryActor, id: "other-actor", companyId: "company-b", branchId: 3 }
const activeBranches = [deliveryActor, otherActor].map(({ branchId, companyId }) => ({
	id: branchId,
	companyId,
}))

function fixture() {
	const invoice: Row = {
		id: 5,
		companyId: "company-a",
		branchId: 2,
		status: "posted",
		recordOrigin: "system_issued",
		postingStatus: "posted",
		paymentStatus: "unpaid",
		customerId: null,
		buyerEmail: "buyer@example.test",
		invoiceNo: "BR002-000005",
		sendToBuyerOnPost: true,
	}
	const state = {
		events: [] as Row[],
		audits: [] as Row[],
		summary: null as string | null,
		summaryAt: null as Date | null,
		failTerminal: false,
	}
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	let active = false
	let tail = Promise.resolve()
	const execute = jest.fn(async (statement: any) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT id FROM branches WHERE")) {
			const [id, companyId] = query.params
			return {
				rows: activeBranches
					.filter(branch => branch.id === id && branch.companyId === companyId)
					.map(branch => ({ id: branch.id })),
			}
		}
		if (query.sql.includes("FROM sales_invoice WHERE") && query.sql.includes("FOR UPDATE"))
			return { rows: [invoice] }
		if (query.sql.includes("INSERT INTO invoice_delivery_events")) {
			const [companyId, salesInvoiceId, status, occurredAt] = query.params
			if (state.failTerminal && status !== "pending") throw new Error("Tracking unavailable")
			const event = { id: state.events.length + 1, companyId, salesInvoiceId, status, occurredAt }
			state.events.push(event)
			return { rows: [{ id: event.id }] }
		}
		if (query.sql.includes("UPDATE sales_invoice SET buyer_delivery_status")) {
			const anchor = Number(query.params.at(-1))
			if (
				!state.events.some(
					event =>
						event.companyId === invoice.companyId &&
						event.salesInvoiceId === invoice.id &&
						event.status === "pending" &&
						event.id > anchor
				)
			) {
				state.summary = String(query.params[0])
				state.summaryAt = query.params[1] as Date
			}
			return { rows: [] }
		}
		if (query.sql.includes("FROM invoice_delivery_events e LEFT JOIN")) {
			return {
				rows: state.events
					.filter(
						event => event.companyId === query.params[0] && event.salesInvoiceId === query.params[1]
					)
					.sort((a, b) => b.id - a.id)
					.map(event => ({
						...event,
						evidence:
							state.audits.find(
								audit =>
									audit.companyId === event.companyId &&
									audit.module === "sales-invoice" &&
									audit.entityName === "invoice_delivery_events" &&
									audit.entityId === String(event.id) &&
									audit.newValues?.protocol === "buyer-invoice-delivery-v1"
							)?.newValues ?? null,
					})),
			}
		}
		if (query.sql.includes("WITH buyer_audits AS")) return { rows: [] }
		if (query.sql.includes('buyer_delivery_status AS "buyerDeliveryStatus"'))
			return {
				rows: [
					{
						id: 5,
						buyerEmail: invoice.buyerEmail,
						buyerDeliveryStatus: state.summary,
						buyerDeliveryAt: state.summaryAt,
					},
				],
			}
		throw new Error(`Unexpected query: ${query.sql}`)
	})
	const db = {
		execute,
		insert: (table: unknown) => ({
			values: (value: Row) => {
				expect(table).toBe(auditLogs)
				return {
					returning: async () => {
						state.audits.push(value)
						return [{ id: state.audits.length }]
					},
				}
			},
		}),
		transaction: (work: (tx: any) => Promise<any>) => {
			const result = tail.then(async () => {
				const before = structuredClone(state)
				active = true
				try {
					return await work(db)
				} catch (error) {
					Object.assign(state, before)
					throw error
				} finally {
					active = false
				}
			})
			tail = result.then(
				() => undefined,
				() => undefined
			)
			return result
		},
	}
	const send = jest.fn(async (message: Row): Promise<BuyerDocumentSendResult> => {
		expect(active).toBe(false)
		expect(message.to).toBe("buyer@example.test")
		expect(state.events[0]!.status).toBe("pending")
		return { success: true, messageId: "<smtp-accepted@example.test>", errorCategory: null }
	})
	renderPdf.mockImplementation(async () => {
		expect(active).toBe(false)
		return Buffer.from("mocked-pdf")
	})
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	Object.defineProperty(service, "db", { value: db })
	Object.defineProperty(service, "email", {
		value: { sendBuyerDocument: send },
		configurable: true,
	})
	service.getInvoiceRow = jest.fn(async () => invoice)
	service.hydrateInvoices = jest.fn(async () => [invoice])
	service.issueBuyerLink = jest.fn(async () => ({
		buyerUrl: 'https://example.test/buyer-invoice/private-token?one=1&two="2"',
		expiresAt: new Date("2026-12-09T00:00:00Z"),
		document: { receipt: { documentNo: 'BR002-000005<&"' }, template: {} },
	}))
	service.documentArchive = { ensurePostedInvoicePdf: jest.fn() }
	jest.mocked(requireCompanyActor).mockResolvedValue(deliveryActor)
	return { service, invoice, state, queries, send, db }
}

beforeEach(() => jest.clearAllMocks())

describe("durable SMTP invoice delivery attempts", () => {
	it("records pending before preparation/send and appends SMTP acceptance without claiming delivery", async () => {
		const f = fixture()
		await expect(f.service.deliverBuyerCopy(5, "actor-a")).resolves.toMatchObject({
			status: "sent",
		})
		expect(f.state.events.map(event => event.status)).toEqual(["pending", "sent"])
		expect(f.state.summary).toBe("sent")
		expect(f.state.audits.map(audit => audit.newValues.attemptId)).toEqual([1, 1])
		expect(f.state.audits[1]!.newValues).toMatchObject({
			channel: "smtp",
			recipient: "buyer@example.test",
			messageId: "<smtp-accepted@example.test>",
			errorCategory: null,
		})
		const evidence = JSON.stringify(f.state.audits)
		expect(evidence).not.toContain("private-token")
		expect(evidence).not.toContain("https://example.test")
		expect(f.send.mock.calls[0]![0].html).toContain("BR002-000005&lt;&amp;&quot;")
		expect(f.send.mock.calls[0]![0].html).toContain("one=1&amp;two=&quot;2&quot;")
		expect(
			f.queries
				.filter(query => query.sql.includes("UPDATE sales_invoice"))
				.every(
					query =>
						query.sql.includes("newer.status = 'pending'") && query.sql.includes("newer.id >")
				)
		).toBe(true)
	})

	it.each([true, false])("persists failed email validation even with quiet=%p", async quiet => {
		const f = fixture()
		f.invoice.buyerEmail = "invalid"
		const delivery = f.service.deliverBuyerCopy(5, "actor-a", quiet)
		if (quiet) await expect(delivery).resolves.toEqual({ status: "failed", expiresAt: null })
		else await expect(delivery).rejects.toThrow()
		expect(f.state.events.map(event => event.status)).toEqual(["pending", "failed"])
		expect(f.state.audits[1]!.newValues.errorCategory).toBe("validation")
		expect(f.send).not.toHaveBeenCalled()
	})

	it.each(["configuration", "preparation", "render", "transport"] as const)(
		"persists an early or send-stage %s failure with no diagnostic secrets",
		async category => {
			const f = fixture()
			if (category === "configuration")
				f.service.issueBuyerLink.mockRejectedValueOnce(
					new BadRequestException("Configure FRONTEND_URL private-secret")
				)
			if (category === "preparation")
				f.service.issueBuyerLink.mockRejectedValueOnce(new Error("private-secret"))
			if (category === "render") renderPdf.mockRejectedValueOnce(new Error("private-secret"))
			if (category === "transport")
				f.send.mockRejectedValueOnce(new Error("SMTP password private-secret"))
			await expect(f.service.deliverBuyerCopy(5, "actor-a", true)).resolves.toMatchObject({
				status: "failed",
			})
			expect(f.state.events.map(event => event.status)).toEqual(["pending", "failed"])
			expect(f.state.audits[1]!.newValues.errorCategory).toBe(category)
			expect(JSON.stringify(f.state.audits)).not.toContain("private-secret")
		}
	)

	it("records a safe configuration failure when the optional email service is unavailable", async () => {
		const f = fixture()
		Object.defineProperty(f.service, "email", { value: undefined, configurable: true })
		await expect(f.service.deliverBuyerCopy(5, "actor-a", true)).resolves.toMatchObject({
			status: "failed",
		})
		expect(f.state.audits[1]!.newValues.errorCategory).toBe("configuration")
	})

	it.each([true, false])(
		"leaves an uncertain attempt pending after SMTP acceptance if terminal persistence fails, quiet=%p",
		async quiet => {
			const f = fixture()
			f.state.failTerminal = true
			await expect(f.service.deliverBuyerCopy(5, "actor-a", quiet)).resolves.toMatchObject({
				status: "pending",
			})
			expect(f.send).toHaveBeenCalledTimes(1)
			expect(f.state.events.map(event => event.status)).toEqual(["pending"])
			expect(f.state.audits).toHaveLength(1)
			expect(f.state.summary).toBe("pending")
		}
	)

	it("retains a newer completed summary when an older SMTP attempt finishes later", async () => {
		const f = fixture()
		let release!: (result: BuyerDocumentSendResult) => void
		let entered!: () => void
		const waiting = new Promise<void>(resolve => {
			entered = resolve
		})
		f.send.mockImplementationOnce(async () => {
			entered()
			return new Promise<BuyerDocumentSendResult>(resolve => {
				release = resolve
			})
		})
		const older = f.service.deliverBuyerCopy(5, "actor-a", true)
		await waiting
		await expect(f.service.deliverBuyerCopy(5, "actor-a", true)).resolves.toMatchObject({
			status: "sent",
		})
		release({ success: false, messageId: null, errorCategory: "transport" })
		await expect(older).resolves.toMatchObject({ status: "failed" })
		expect(f.state.events.map(event => event.status)).toEqual([
			"pending",
			"pending",
			"sent",
			"failed",
		])
		expect(f.state.audits.map(audit => audit.newValues.attemptId)).toEqual([1, 2, 2, 1])
		expect(f.state.summary).toBe("sent")
	})

	it("does not record a delivery attempt for unauthorized or unissued invoices", async () => {
		const f = fixture()
		jest.mocked(requireCompanyActor).mockResolvedValueOnce(otherActor)
		await expect(f.service.deliverBuyerCopy(5, "other-actor")).rejects.toThrow("not found")
		f.invoice.status = "draft"
		await expect(f.service.deliverBuyerCopy(5, "actor-a")).rejects.toThrow("Only issued")
		expect(f.state.events).toEqual([])
		expect(f.send).not.toHaveBeenCalled()
	})

	it("keeps repeat financial post calls from automatically resending SMTP", async () => {
		const f = fixture()
		f.service.postWithinTransaction = jest
			.fn()
			.mockResolvedValueOnce(true)
			.mockResolvedValueOnce(false)
		await f.service.post(5, "actor-a")
		await f.service.post(5, "actor-a")
		expect(f.send).toHaveBeenCalledTimes(1)
		expect(f.state.events).toHaveLength(2)
	})

	it("returns false from the actual idempotent posting path without starting a send", async () => {
		const f = fixture()
		f.invoice.canonicalJournalEntryId = 77
		const tx = {
			execute: f.db.execute,
			select: () => ({
				from: () => ({ where: () => ({ limit: () => ({ for: async () => [f.invoice] }) }) }),
			}),
		}
		await expect(f.service.postWithinTransaction(tx, 5, "actor-a")).resolves.toBe(false)
		expect(f.state.events).toEqual([])
	})
})

describe("scoped invoice delivery history", () => {
	it("returns correlated attempts and leaves legacy receipt/unattributed events unknown", async () => {
		const f = fixture()
		await f.service.deliverBuyerCopy(5, "actor-a", true)
		f.state.events.push({
			id: 90,
			companyId: "company-a",
			salesInvoiceId: 5,
			status: "sent",
			occurredAt: new Date("2026-12-01T12:00:00Z"),
		})
		f.state.audits.push({
			companyId: "company-a",
			module: "receipts",
			entityName: "sales_payments",
			entityId: "90",
			newValues: { status: "sent" },
		})
		f.state.events.push({
			id: 91,
			companyId: "company-b",
			salesInvoiceId: 5,
			status: "sent",
			occurredAt: new Date(),
		})
		const history = await f.service.buyerDeliveryHistory(5, "actor-a")
		expect(history).toHaveLength(3)
		expect(history.find((event: Row) => event.id === 90)).toMatchObject({
			id: 90,
			status: "sent",
			occurredAt: "2026-12-01T12:00:00.000Z",
			channel: "unknown",
			attemptId: null,
			recipient: null,
			messageId: null,
			errorCategory: null,
		})
		expect(
			history.find((event: Row) => event.channel === "smtp" && event.status === "sent")
		).toMatchObject({
			channel: "smtp",
			attemptId: 1,
			recipient: "buyer@example.test",
			messageId: "<smtp-accepted@example.test>",
		})
		const query = f.queries.find(query =>
			query.sql.includes("FROM invoice_delivery_events e LEFT JOIN")
		)
		expect(query?.sql).toContain("AT TIME ZONE 'UTC'")
		expect(query?.params).toEqual(["company-a", 5])
		jest.mocked(requireCompanyActor).mockResolvedValueOnce(otherActor)
		await expect(f.service.buyerDeliveryHistory(5, "other-actor")).rejects.toThrow("not found")
	})

	it.each(["pending", "sent", "failed", "old-unrecognized"])(
		"retains known summary status and normalizes %s without audit inference",
		async status => {
			const f = fixture()
			f.state.summary = status
			const extras = await f.service.invoiceExtras([5])
			expect(extras.get(5).buyerDeliveryStatus).toBe(
				status === "old-unrecognized" ? "unknown" : status
			)
			expect(f.queries[0]!.sql).toContain("AT TIME ZONE 'UTC'")
		}
	)
})
