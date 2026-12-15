import { z } from "zod"

import { AccountingAuditEventSchema } from "@repo/contracts/accounting-audit-schema"

import {
	journalRecordEvents,
	paymentRecordEvents,
	publishAuditEvents,
	refundRecordEvents,
	returnRecordEvents,
	salesInvoiceRecordEvents,
	voidRecordEvents,
} from "./accounting-audit.records"

const listSchema = z.array(AccountingAuditEventSchema)

const postedInvoice = {
	id: 48,
	companyId: "company-a",
	branchId: null,
	terminalId: null,
	cashierId: null,
	userName: null,
	userRole: null,
	invoiceNo: "",
	receiptNo: "000000000048",
	status: "posted",
	netAmount: "100.00",
	balanceDue: "0.00",
	outputVatAmount: "10.71",
	createdAt: new Date("2026-11-20T02:00:00.000Z"),
	postedAt: new Date("2026-11-20T02:05:00.000Z"),
}

describe("audit list output schema", () => {
	it("accepts derived rows with nullable and empty source fields", () => {
		const events = publishAuditEvents([
			...salesInvoiceRecordEvents(postedInvoice),
			...salesInvoiceRecordEvents({
				...postedInvoice,
				id: 47,
				invoiceNo: "000000000047",
				branchId: null,
				terminalId: null,
				cashierId: null,
				postedAt: new Date(0),
			}),
			...paymentRecordEvents({
				id: 3,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				receivedById: null,
				userName: null,
				userRole: null,
				amount: "50.00",
				paymentMethod: "cash",
				referenceNo: null,
				invoiceNo: "",
				receiptNo: "000000000048",
				receivedAt: new Date("2026-11-20T03:00:00.000Z"),
			}),
			...voidRecordEvents({
				id: 4,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				userId: null,
				userName: null,
				userRole: null,
				invoiceNo: null,
				receiptNo: "",
				documentNo: "VOID-4",
				amount: null,
				createdAt: new Date("2026-11-21T01:00:00.000Z"),
				postedAt: new Date(0),
			}),
			...refundRecordEvents({
				id: 5,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				userId: null,
				userName: null,
				userRole: null,
				invoiceNo: "000000000048",
				receiptNo: null,
				documentNo: "RF-5",
				amount: "10.00",
				createdAt: new Date("2026-11-21T02:00:00.000Z"),
				postedAt: new Date(0),
			}),
			...returnRecordEvents({
				id: 6,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				userId: null,
				userName: null,
				userRole: null,
				invoiceNo: null,
				receiptNo: null,
				documentNo: "RET-6",
				amount: null,
				createdAt: new Date("2026-11-21T03:00:00.000Z"),
				postedAt: new Date(0),
			}),
			...journalRecordEvents({
				id: 7,
				companyId: "company-a",
				branchId: null,
				terminalId: null,
				referenceNo: "",
				description: "Posted sales invoice",
				status: "Posted",
				createdAt: new Date("2026-11-20T02:05:00.000Z"),
				postedAt: new Date("2026-11-20T02:05:00.000Z"),
				createdById: null,
				postedById: null,
				createdByName: null,
				postedByName: null,
				createdByRole: null,
				postedByRole: null,
			}),
			{
				id: "12",
				companyId: "company-a",
				branchId: "9",
				terminalId: "0",
				userId: null,
				userName: null,
				userRole: null,
				action: "post",
				module: "sales-invoice",
				entityName: "sales_invoice",
				entityId: 48,
				activity: "Posted sales invoice 000000000048",
				oldValues: ["not-a-record"],
				newValues: { referenceNo: null, netAmount: "100.00" },
				ipAddress: null,
				userAgent: null,
				reference: "000000000048",
				createdAt: "2026-11-20T02:05:00.000Z",
				sourceHref: "/accounting/sales-invoice",
				origin: "audit_log",
			},
		])
		expect(listSchema.parse(events).length).toBeGreaterThan(0)
		expect(events.some(event => event.reference === "000000000047")).toBe(true)
		const stored = events.find(event => event.id === 12)
		expect(stored?.branchId).toBe(9)
		expect(stored?.terminalId).toBeNull()
		expect(stored?.oldValues).toBeNull()
		expect(stored?.entityId).toBe("48")
	})

	it("drops a row that still cannot satisfy the output schema", () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined)
		const events = publishAuditEvents([
			{ origin: "record", module: "sales-invoice", action: "post" },
			...salesInvoiceRecordEvents(postedInvoice),
		])
		expect(listSchema.parse(events).every(event => event.entityId === "48")).toBe(true)
		expect(warn).toHaveBeenCalled()
		expect(String(warn.mock.calls[0]?.[0])).not.toMatch(/password|token|secret/i)
		warn.mockRestore()
	})
})
