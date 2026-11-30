import { refundTransactions, salesInvoices, salesReturns, voidTransactions } from "@repo/db/schema"

import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { RefundTransactionsService } from "@/modules/v1/refund-transactions/refund-transactions.service"
import { SalesReturnsService } from "@/modules/v1/sales-returns/sales-returns.service"
import { VoidTransactionsService } from "@/modules/v1/void-transactions/void-transactions.service"

jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/adjustment-documents/adjustment-document.factory", () => ({
	createPostedAdjustmentDocument: jest.fn(),
}))

const kinds = [
	{
		Service: VoidTransactionsService,
		table: voidTransactions,
		timestamp: "voidedAt",
		event: "invoice_voided",
		entryMethod: "createVoidReversalEntry",
		status: "voided",
	},
	{
		Service: RefundTransactionsService,
		table: refundTransactions,
		timestamp: "refundedAt",
		event: "invoice_refunded",
		entryMethod: "createRefundReversalEntry",
		status: "paid",
	},
	{
		Service: SalesReturnsService,
		table: salesReturns,
		timestamp: "returnedAt",
		event: "sales_return",
		entryMethod: "createReturnReversalEntry",
		status: "refunded",
	},
] as const

function fixture(kind: (typeof kinds)[number], raced = false) {
	const state = {
		invoice: {
			id: 5,
			companyId: "company-a",
			customerId: null,
			branchId: null,
			terminalId: null,
			status: "paid",
			amountPaid: "100.00",
			netAmount: "100.00",
			balanceDue: "0.00",
			outputVatAmount: "0.00",
			invoiceNo: "000005",
			receiptNo: "000005",
		},
		source: {
			id: 6,
			salesInvoiceId: 5,
			originalJournalEntryId: 20,
			reversalJournalEntryId: null as number | null,
			voidedAt: new Date(0),
			refundedAt: new Date(0),
			returnedAt: new Date(0),
			refundAmount: "50.00",
			returnAmount: "100.00",
			outputVatAmount: "0.00",
			approvedById: "approver",
			processedById: "actor",
			reason: "Synthetic adjustment",
			restock: false,
		},
		journals: [] as number[],
		documents: [] as any[],
		adjustments: 0,
	}
	const locks: unknown[] = []
	let insideTransaction = false
	function select() {
		let table: unknown
		const query: any = {
			from: (value: unknown) => {
				table = value
				return query
			},
			where: () => query,
			limit: () => query,
			for: () => {
				locks.push(table)
				if (raced) {
					state.source[kind.timestamp] = new Date()
					state.source.reversalJournalEntryId = 88
				}
				return query
			},
			then: (resolve: (value: unknown[]) => unknown) =>
				Promise.resolve([
					structuredClone(table === salesInvoices ? state.invoice : state.source),
				]).then(resolve),
		}
		return query
	}
	const tx = {
		select,
		update: (table: unknown) => ({
			set: (patch: any) => ({
				where: async () =>
					Object.assign(table === salesInvoices ? state.invoice : state.source, patch),
			}),
		}),
	}
	const transaction = jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
		const before = structuredClone(state)
		insideTransaction = true
		try {
			return await operation(tx)
		} catch (error) {
			Object.assign(state, before)
			throw error
		} finally {
			insideTransaction = false
		}
	})
	const archive = {
		captureInvoice: jest.fn(async (client: unknown, invoiceId: number, event: string) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.documents.push({ invoiceId, event, invoice: structuredClone(state.invoice) })
		}),
	}
	const service: any = new kind.Service(
		{} as never,
		archive as never,
		{ reverseWithinTransaction: jest.fn() } as never
	)
	Object.defineProperty(service, "db", { value: { transaction, select } })
	service.getInvoice = jest.fn(async () => structuredClone(state.invoice))
	service.assertInvoiceWorkspace = jest.fn(async () => structuredClone(state.invoice))
	service.assertInvoiceCanBeVoided = jest.fn(async () => [])
	service.assertInvoiceCanBeRefunded = jest.fn()
	service.assertInvoiceCanBeReturned = jest.fn()
	service.getRefundableBalance = jest.fn(async () => 100)
	service.getPostedRefundTotal = jest.fn(async () => 0)
	service.getPostedReturnTotal = jest.fn(async () => 0)
	service[kind.entryMethod] = jest.fn(async () => {
		state.journals.push(77)
		return 77
	})
	if (kind.Service === RefundTransactionsService) {
		service.requireWorkspace = jest.fn(async () => ({
			actorId: "actor",
			companyId: "company-a",
			branchId: null,
		}))
		service.validateInvoiceReferences = jest.fn()
		service.validateRefundReferences = jest.fn()
		service.getOwnedJournal = jest.fn()
		service.getLinkedReturn = jest.fn(async () => null)
		service.refundFinancialState = jest.fn(async () => ({
			postedReturns: 0,
			postedStandaloneRefunds: 0,
		}))
	}
	if (kind.Service === SalesReturnsService) {
		service.requireWorkspace = jest.fn(async (_actor, _write, client) => ({
			actor: { id: "actor" },
			companyId: "company-a",
			branchId: null,
			client: client ?? service.db,
		}))
		service.validateInvoiceReferences = jest.fn()
		service.validateReturnReferences = jest.fn()
		service.getLine = jest.fn(async () => ({}))
		service.assertReturnAllocation = jest.fn()
		service.getPostedReturnTotal = jest.fn(async () => 100)
		service.getStandaloneRefundTotal = jest.fn(async () => 0)
	}
	service.writeAudit = jest.fn()
	service.get = jest.fn(async () => ({ id: 6 }))
	jest.mocked(createPostedAdjustmentDocument).mockImplementation(async () => {
		state.adjustments++
		return {} as never
	})
	return { service, archive, state, tx, locks }
}

describe.each(kinds)("$event document capture", kind => {
	it("captures the final invoice state inside the same adjustment transaction", async () => {
		const { service, archive, state, tx, locks } = fixture(kind)
		await service.post({ id: 6, postedById: "actor" }, "actor")
		expect(locks).toContain(kind.table)
		if (kind.Service === RefundTransactionsService)
			expect(service.getInvoice).toHaveBeenCalledWith(
				5,
				expect.objectContaining({ companyId: "company-a" }),
				tx,
				true
			)
		else if (kind.Service === SalesReturnsService)
			expect(service.getInvoice).toHaveBeenCalledWith(
				5,
				expect.objectContaining({ companyId: "company-a", client: tx }),
				true
			)
		else expect(service.getInvoice).toHaveBeenCalledWith(5, tx, true)
		expect(service.getInvoice.mock.invocationCallOrder.at(-1)).toBeLessThan(
			service[kind.entryMethod].mock.invocationCallOrder[0]
		)
		expect(archive.captureInvoice).toHaveBeenCalledWith(tx, 5, kind.event, "actor")
		expect(state.documents).toEqual([
			expect.objectContaining({
				invoiceId: 5,
				event: kind.event,
				invoice: expect.objectContaining({ status: kind.status }),
			}),
		])
		expect(state.journals).toEqual([77])
	})

	it("rolls back the financial adjustment if document capture is unavailable", async () => {
		const { service, archive, state } = fixture(kind)
		const before = structuredClone(state)
		archive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(service.post({ id: 6, postedById: "actor" }, "actor")).rejects.toThrow(
			"capture unavailable"
		)
		expect(state).toEqual(before)
	})

	it("does not duplicate posting or archive intent when another request posted before the source lock", async () => {
		const { service, archive, state } = fixture(kind, true)
		await service.post({ id: 6, postedById: "actor" }, "actor")
		expect(service[kind.entryMethod]).not.toHaveBeenCalled()
		expect(archive.captureInvoice).not.toHaveBeenCalled()
		expect(state.documents).toHaveLength(0)
		expect(state.source.reversalJournalEntryId).toBe(88)
	})
})
