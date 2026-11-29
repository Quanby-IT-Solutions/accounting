import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	customers,
	glJournalEntries,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	users,
} from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesReturnsService } from "./sales-returns.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/adjustment-documents/adjustment-document.factory", () => ({
	createPostedAdjustmentDocument: jest.fn(),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(() => true),
}))
jest.mock("@/common/security/page-access", () => ({
	assertActionPageAccess: jest.fn(async () => undefined),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(),
}))

const invoice = {
	id: 1,
	companyId: "company-a",
	branchId: null,
	terminalId: null,
	customerId: null,
	receiptNo: "OR-1",
	invoiceNo: "INV-1",
	transactionNo: "TX-1",
	status: "paid",
	netAmount: "112.00",
	amountPaid: "112.00",
	balanceDue: "0.00",
	outputVatAmount: "12.00",
	canonicalJournalEntryId: null,
}

const line = {
	id: 1,
	salesInvoiceId: 1,
	description: "Widget",
	quantity: "1.0000",
	netAmount: "112.00",
	outputVatAmount: "12.00",
}

const refund = {
	id: 9,
	salesInvoiceId: 1,
	refundNo: "RF-9",
	refundAmount: "112.00",
	outputVatAmount: "12.00",
	refundedAt: new Date(0),
	reason: "Refund",
}

function salesReturn(id: number, overrides: Record<string, unknown> = {}) {
	return {
		id,
		salesInvoiceId: 1,
		salesInvoiceLineId: 1,
		returnNo: `RET-${id}`,
		reason: "Customer return",
		returnAmount: "100.00",
		outputVatAmount: "12.00",
		quantitySold: "1.0000",
		quantityReturned: "1.0000",
		itemCondition: "good",
		restock: false,
		processedById: "actor-a",
		approvedById: null,
		originalJournalEntryId: null,
		returnedAt: new Date(0),
		createdAt: new Date("2026-01-01T00:00:00Z"),
		reversalJournalEntryId: null,
		linkedRefundId: null,
		creditMemoRef: null,
		notes: null,
		...overrides,
	}
}

function database(returns: Array<Record<string, unknown>>) {
	const writes: string[] = []
	const rowsFor = (table: unknown, shape: unknown) => {
		if (table === users) return [{ branchId: null, isAdmin: true, role: "super_administrator" }]
		if (table === salesInvoices) return [invoice]
		if (table === salesInvoiceLines) return [line]
		if (table === refundTransactions) return [refund]
		if (table === customers || table === adjustmentDocuments || table === glJournalEntries)
			return []
		if (table === salesReturns) {
			return shape && typeof shape === "object" && "row" in shape
				? returns.map(row => ({ row }))
				: returns
		}
		return []
	}
	const select = (shape?: unknown) => {
		let table: unknown
		const query: Record<string, unknown> = {}
		const chain = () => query
		Object.assign(query, {
			from(value: unknown) {
				table = value
				return query
			},
			innerJoin: chain,
			leftJoin: chain,
			where: chain,
			orderBy: chain,
			groupBy: chain,
			limit: chain,
			offset: chain,
			for: chain,
			then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
				return Promise.resolve(rowsFor(table, shape)).then(resolve, reject)
			},
		})
		return query
	}
	const write = (kind: string) => {
		writes.push(kind)
		const result: Record<string, unknown> = {}
		const chain = () => result
		Object.assign(result, {
			set: chain,
			values: chain,
			where: chain,
			returning: chain,
			then(resolve: (value: unknown) => unknown) {
				return Promise.resolve([]).then(resolve)
			},
		})
		return result
	}
	const db = {
		select,
		update: () => write("update"),
		insert: () => write("insert"),
		transaction: async (operation: (tx: unknown) => Promise<unknown>) => operation(db),
	}
	return { db, writes }
}

describe("sales return list reads", () => {
	const linked = salesReturn(1, {
		linkedRefundId: 9,
		returnAmount: "100.00",
		outputVatAmount: "12.00",
	})
	const clean = salesReturn(2, {
		outputVatAmount: "0.00",
		returnAmount: "10.00",
		returnNo: "RET-2",
	})
	const missingInvoice = salesReturn(3, { salesInvoiceId: 99, outputVatAmount: "0.00" })
	const unreadable = salesReturn(4, { returnedAt: "not-a-date", outputVatAmount: "0.00" })

	beforeEach(() => {
		jest.mocked(requireCompanyActor).mockResolvedValue({
			id: "actor-a",
			companyId: "company-a",
			branchId: null,
			name: "Actor",
			email: "actor-a@example.test",
			role: "super_administrator",
			isAdmin: true,
			isSuspended: false,
			lockedAt: null,
			mustChangePassword: false,
		} as never)
	})

	it("lists a return whose linked refund still carries VAT without dropping the other rows", async () => {
		const { db } = database([linked, clean, missingInvoice, unreadable])
		jest.mocked(createDBClient).mockReturnValue(db as never)
		const service = new SalesReturnsService({} as never, {} as never)
		const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined)

		const listed = await service.list({}, "actor-a")

		expect(listed.map(row => row.id)).toEqual([1, 2])
		expect(listed[0]).toMatchObject({
			linkedRefundId: 9,
			linkedRefundRef: "RF-9",
			outputVatAmount: "12.00",
			returnAmount: "100.00",
		})
		expect(listed[1]).toMatchObject({ id: 2, linkedRefundId: null, outputVatAmount: "0.00" })
		expect(warn).toHaveBeenCalledWith("[sales-returns] skipped return 3 (invoice unavailable)")
		expect(warn.mock.calls.join(" ")).not.toMatch(/12\.00|RF-9|password|secret|token/)
		warn.mockRestore()
	})

	it("still rejects an update when the linked refund would reverse VAT again", async () => {
		const { db, writes } = database([linked])
		jest.mocked(createDBClient).mockReturnValue(db as never)
		const service = new SalesReturnsService({} as never, {} as never)

		await expect(service.update({ id: 1, returnReason: "Edited" }, "actor-a")).rejects.toThrow(
			"The linked refund must settle this return credit without another VAT reversal."
		)
		expect(writes).toEqual([])
	})
})
