import { PgDialect } from "drizzle-orm/pg-core"

import {
	looseleafSourceDocuments,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
} from "@repo/db/schema"

import { ensureInvoicePostingAccount } from "../sales-invoice-official-receipt/invoice-posting-accounts"
import { PaymentsService } from "./payments.service"

jest.mock("../sales-invoice-official-receipt/invoice-posting-accounts", () => ({
	ensureInvoicePostingAccount: jest.fn(async () => 1150),
}))

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const invoiceSeed = {
	transactionDate: new Date("2025-01-01T16:00:00Z"),
	id: 5,
	companyId: "company-a",
	customerId: null,
	branchId: null,
	invoiceNo: "SI-5",
	transactionNo: "TXN-5",
	status: "posted",
	netAmount: "100.00",
	amountPaid: "0.00",
	balanceDue: "100.00",
	vatableAmount: "0.00",
	outputVatAmount: "0.00",
	zeroRatedAmount: "0.00",
}
const input = { salesInvoiceId: 5, tenderType: "cash", amountTendered: "100.00" } as const

function fixture() {
	const state = {
		invoice: { ...invoiceSeed },
		payments: [] as any[],
		books: [] as any[],
		documents: [] as any[],
		returns: [] as any[],
		refunds: [] as any[],
	}
	const locks: unknown[] = []
	const reads: { table: unknown; sql: string; params: unknown[] }[] = []
	const dialect = new PgDialect()
	const tx = {
		select: jest.fn(() => {
			let table: unknown
			let filter: any
			const query: any = {
				from: jest.fn((value: unknown) => {
					table = value
					return query
				}),
				where: jest.fn((value: unknown) => {
					filter = value
					return query
				}),
				innerJoin: jest.fn(() => query),
				limit: jest.fn(() => query),
				for: jest.fn(() => {
					locks.push(table)
					return query
				}),
				then(resolve: (value: unknown[]) => unknown) {
					const compiled = filter ? dialect.sqlToQuery(filter) : { sql: "", params: [] }
					const params = compiled.params
					reads.push({ table, ...compiled })
					const rows =
						table === salesInvoices
							? [state.invoice]
							: table === salesPayments
								? state.payments.filter(row => {
										if (compiled.sql.includes("reference_no"))
											return params.includes(row.referenceNo) && params.includes(row.status)
										if (compiled.sql.includes("reversal_journal_entry_id"))
											return (
												row.salesInvoiceId === state.invoice.id &&
												row.status === "posted" &&
												(row.reversalJournalEntryId === null ||
													row.reversalJournalEntryId === undefined) &&
												params.includes(state.invoice.companyId) &&
												params.includes("posted")
											)
										return false
									})
								: table === salesReturns
									? state.returns.filter(
											row =>
												row.salesInvoiceId === state.invoice.id &&
												row.returnedAt.getTime() > 0 &&
												row.reversalJournalEntryId !== null
										)
									: table === refundTransactions
										? state.refunds.filter(
												row =>
													row.salesInvoiceId === state.invoice.id &&
													row.refundedAt.getTime() > 0 &&
													row.reversalJournalEntryId !== null
											)
										: table === looseleafSourceDocuments
											? state.books
											: []
					return Promise.resolve(rows).then(resolve)
				},
			}
			return query
		}),
		insert: jest.fn((table: unknown) => ({
			values: (value: any) => {
				const row = {
					canonicalJournalEntryId: null,
					reversalJournalEntryId: null,
					...value,
					id: 10 + state.payments.length,
				}
				if (table === salesPayments) state.payments.push(row)
				if (table === looseleafSourceDocuments) state.books.push(row)
				return {
					returning: async () => [row],
					then: (resolve: (value: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
				}
			},
		})),
		update: jest.fn((table: unknown) => ({
			set: (patch: any) => ({
				where: async (condition: any) => {
					const id = dialect.sqlToQuery(condition).params[0]
					if (table === salesInvoices) Object.assign(state.invoice, patch)
					if (table === salesPayments)
						Object.assign(state.payments.find(row => row.id === id) ?? {}, patch)
				},
			}),
		})),
	}
	const transaction = jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
		const before = structuredClone(state)
		try {
			return await operation(tx)
		} catch (error) {
			Object.assign(state, before)
			throw error
		}
	})
	const canonical = { postWithinTransaction: jest.fn().mockResolvedValue({ journalEntryId: 77 }) }
	const archive = {
		captureInvoice: jest.fn(async (client: unknown, id: number, event: string) => {
			expect(client).toBe(tx)
			state.documents.push({ kind: "invoice", id, event, invoice: structuredClone(state.invoice) })
		}),
		capturePayment: jest.fn(async (client: unknown, id: number, event: string) => {
			expect(client).toBe(tx)
			state.documents.push({
				kind: "payment",
				id,
				event,
				invoice: structuredClone(state.invoice),
				payment: structuredClone(state.payments.find(row => row.id === id)),
			})
		}),
	}
	const service = new PaymentsService(canonical as never, archive as never)
	Object.defineProperty(service, "db", { value: { transaction } })
	jest.spyOn(service as any, "assertCompany").mockResolvedValue(undefined)
	jest
		.spyOn(service as any, "getPostingAccountId")
		.mockImplementation(async (_tx, _company, code) => Number(code))
	jest.spyOn(service, "get").mockImplementation(async id => ({ id }) as never)
	return { service, tx, transaction, canonical, archive, state, locks, reads }
}

describe("source payment journal integrity", () => {
	it("keeps an earlier payment's recorded balance after later collections and reconciliation", async () => {
		const { service, tx, state } = fixture()
		await service.create(
			{ ...input, amountTendered: "40.00", referenceNo: "FIRST", notes: "Original payment note" },
			"actor"
		)
		const first = state.payments[0]!
		expect(JSON.parse(first.ewalletProvider)).toMatchObject({
			balanceDueAfter: "60.00",
			amountTendered: "40.00",
			notes: "Original payment note",
		})
		await service.create({ ...input, amountTendered: "60.00", referenceNo: "SECOND" }, "actor")
		const db = (service as any).db
		db.select = tx.select
		db.update = tx.update
		const [original] = await (service as any).hydrate([first])
		expect(original.balanceDueAfter).toBe("60.00")
		expect(state.invoice.balanceDue).toBe("0.00")
		jest.spyOn(service as any, "getPaymentRow").mockResolvedValue(first)
		jest.spyOn(service as any, "assertInvoiceCompany").mockResolvedValue(undefined)
		await service.updateReconciliation(
			{ id: first.id, reconciliationStatus: "reconciled" },
			"actor"
		)
		expect(JSON.parse(first.ewalletProvider)).toMatchObject({
			balanceDueAfter: "60.00",
			amountTendered: "40.00",
			notes: "Original payment note",
			reconciliationStatus: "reconciled",
		})
	})

	it.each(["captureInvoice", "capturePayment"] as const)(
		"rolls back payment, balances, journals and archive intent when %s fails",
		async method => {
			const { service, archive, state } = fixture()
			archive[method].mockRejectedValueOnce(new Error("archive intent unavailable"))
			await expect(service.create(input, "actor")).rejects.toThrow("archive intent unavailable")
			expect(state.invoice).toEqual(invoiceSeed)
			expect(state.payments).toHaveLength(0)
			expect(state.books).toHaveLength(0)
			expect(state.documents).toHaveLength(0)
		}
	)

	it("captures separate partial-payment receipts at each payment's transaction balance", async () => {
		const { service, state } = fixture()
		await service.create({ ...input, amountTendered: "40.00", referenceNo: "FIRST" }, "actor")
		await service.create({ ...input, amountTendered: "60.00", referenceNo: "SECOND" }, "actor")
		const receipts = state.documents.filter(row => row.kind === "payment")
		expect(receipts).toHaveLength(2)
		expect(receipts[0]).toMatchObject({
			invoice: { balanceDue: "60.00", status: "partially_paid" },
			payment: { amount: "40.00" },
		})
		expect(receipts[1]).toMatchObject({
			invoice: { balanceDue: "0.00", status: "paid" },
			payment: { amount: "60.00" },
		})
		expect(receipts[0].id).not.toBe(receipts[1].id)
	})
	it("locks the invoice and records one linked collection, journal, and cash-receipts row", async () => {
		const { service, tx, canonical, archive, state, locks } = fixture()
		const payment = await service.createWithinTransaction(
			tx,
			{ ...input, amountTendered: "125.00" },
			"actor"
		)
		expect(archive.captureInvoice).toHaveBeenCalledWith(tx, 5, "payment_recorded", "actor")
		expect(archive.capturePayment).toHaveBeenCalledWith(tx, payment.id, "payment_recorded", "actor")
		expect(locks).toContain(salesInvoices)
		expect(state.invoice).toMatchObject({
			status: "paid",
			amountPaid: "100.00",
			balanceDue: "0.00",
		})
		expect(state.payments).toHaveLength(1)
		expect(state.books).toHaveLength(1)
		expect(state.books[0]).toMatchObject({
			grossAmount: "100.00",
			canonicalJournalEntryId: 77,
			sourceRecordId: String(payment.id),
			vatRate: "0.000000",
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				lines: [
					expect.objectContaining({ primaryAccountId: 1010, debit: 100, credit: 0 }),
					expect.objectContaining({ primaryAccountId: 1100, debit: 0, credit: 100 }),
				],
				entryDate: state.books[0].documentDate,
			})
		)
	})

	it.each([
		[{ ...input, amountTendered: "1.00", amountApplied: "100.00" }, "amount received"],
		[{ ...input, tenderType: "on_account" }, "not a payment"],
		[{ ...input, tenderType: "mixed_tender" }, "each tender component"],
		[{ ...input, amountTendered: "101.00", amountApplied: "101.00" }, "payable balance"],
		[{ ...input, amountTendered: "NaN" }, "greater than zero"],
	] as const)(
		"rejects invalid settlement before any source or journal writes",
		async (payload, message) => {
			const { service, tx, state, canonical } = fixture()
			await expect(service.createWithinTransaction(tx, payload, "actor")).rejects.toThrow(message)
			expect(state.payments).toHaveLength(0)
			expect(state.books).toHaveLength(0)
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		}
	)

	it("checks the current locked balance rather than accepting an already-settled invoice", async () => {
		const { service, tx, state, locks } = fixture()
		Object.assign(state.invoice, { status: "paid", amountPaid: "100.00", balanceDue: "0.00" })
		await expect(service.createWithinTransaction(tx, input, "actor")).rejects.toThrow(
			"fully settled"
		)
		expect(locks).toEqual([salesInvoices])
		expect(state.payments).toHaveLength(0)
	})

	it("rolls back the collection and balance when canonical journal posting fails", async () => {
		const { service, canonical, state } = fixture()
		canonical.postWithinTransaction.mockRejectedValue(new Error("closed period"))
		await expect(service.create(input, "actor")).rejects.toThrow("closed period")
		expect(state.invoice.amountPaid).toBe("0.00")
		expect(state.payments).toHaveLength(0)
		expect(state.books).toHaveLength(0)
	})

	it("retries an imported payment under the invoice lock without duplicating its journal", async () => {
		const { service, tx, canonical, archive, state } = fixture()
		const payload = { ...input, referenceNo: "QLEGAL-1" }
		const first = await service.createWithinTransaction(tx, payload, "actor", {
			idempotentReference: true,
		})
		const second = await service.createWithinTransaction(tx, payload, "actor", {
			idempotentReference: true,
		})
		expect(second.id).toBe(first.id)
		expect(archive.captureInvoice).toHaveBeenCalledTimes(1)
		expect(archive.capturePayment).toHaveBeenCalledTimes(1)
		expect(state.payments).toHaveLength(1)
		expect(state.books).toHaveLength(1)
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
		await expect(
			service.createWithinTransaction(tx, { ...payload, amountTendered: "99.00" }, "actor", {
				idempotentReference: true,
			})
		).rejects.toThrow("different payment details")
	})

	it("deduplicates a public cash-payment retry while preserving its original over-tendered amount", async () => {
		const { service, canonical, state } = fixture()
		const payload = { ...input, referenceNo: "COLLECTION-RETRY-1", amountTendered: "125.00" }
		const first = await service.create(payload, "actor")
		const second = await service.create(payload, "actor")
		expect(second.id).toBe(first.id)
		expect(state.payments).toHaveLength(1)
		expect(state.books).toHaveLength(1)
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
		await expect(service.create({ ...payload, amountApplied: "90.00" }, "actor")).rejects.toThrow(
			"different payment details"
		)
	})

	it("reverses once, restores receivables, and retains the signed book correction on retry", async () => {
		const { service, tx, canonical, archive, state } = fixture()
		const original = await service.createWithinTransaction(tx, input, "actor")
		jest
			.spyOn(service as any, "getPaymentRow")
			.mockImplementation(async id => state.payments.find(row => row.id === id))
		const originalReceipt = structuredClone(state.documents.find(row => row.kind === "payment"))
		const first = await service.reverse({ id: original.id }, "actor")
		const second = await service.reverse({ id: original.id }, "actor")
		expect(second.id).toBe(first.id)
		expect(state.invoice).toMatchObject({
			amountPaid: "0.00",
			balanceDue: "100.00",
			status: "posted",
		})
		expect(state.documents.find(row => row.kind === "payment")).toEqual(originalReceipt)
		expect(archive.captureInvoice).toHaveBeenCalledTimes(2)
		expect(archive.capturePayment).toHaveBeenCalledTimes(2)
		expect(archive.capturePayment).toHaveBeenLastCalledWith(
			tx,
			first.id,
			"payment_reversed",
			"actor"
		)
		expect(state.payments).toHaveLength(2)
		expect(state.books.map(row => row.grossAmount)).toEqual(["100.00", "-100.00"])
		expect(state.payments[0].reversalJournalEntryId).toBe(77)
		expect(JSON.parse(state.payments[1].ewalletProvider)).toMatchObject({
			balanceDueAfter: "100.00",
			amountTendered: "-100.00",
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(2)
		expect(canonical.postWithinTransaction).toHaveBeenLastCalledWith(
			tx,
			expect.objectContaining({
				sourceDocumentType: "sales_payment_refund",
				reversesJournalEntryId: 77,
				lines: [
					expect.objectContaining({ primaryAccountId: 1100, debit: 100, credit: 0 }),
					expect.objectContaining({ primaryAccountId: 1010, debit: 0, credit: 100 }),
				],
			})
		)
	})
	it("collects only the effective balance after a posted return and does not reopen the credit", async () => {
		const { service, state } = fixture()
		state.returns.push({
			salesInvoiceId: 5,
			returnAmount: "40.00",
			linkedRefundId: null,
			returnedAt: new Date(),
			reversalJournalEntryId: 80,
		})
		state.invoice.balanceDue = "60.00"
		await service.create({ ...input, amountTendered: "60.00" }, "actor")
		expect(state.invoice).toMatchObject({ amountPaid: "60.00", balanceDue: "0.00", status: "paid" })
		expect(JSON.parse(state.payments[0].ewalletProvider).balanceDueAfter).toBe("0.00")
	})

	it("rejects excess positive collection even when the invoice header balance is stale", async () => {
		const { service, state, canonical } = fixture()
		state.returns.push({
			salesInvoiceId: 5,
			returnAmount: "40.00",
			linkedRefundId: null,
			returnedAt: new Date(),
			reversalJournalEntryId: 80,
		})
		await expect(
			service.create({ ...input, amountTendered: "100.00", amountApplied: "100.00" }, "actor")
		).rejects.toThrow("payable balance")
		expect(state.payments).toHaveLength(0)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		await service.create({ ...input, amountTendered: "100.00" }, "actor")
		expect(state.payments[0].amount).toBe("60.00")
		expect(state.invoice.balanceDue).toBe("0.00")
	})

	it("permits reversal of existing excess collections and reopens only the actual remaining amount", async () => {
		const { service, state } = fixture()
		const payment20 = await service.create({ ...input, amountTendered: "20.00" }, "actor")
		const payment30 = await service.create({ ...input, amountTendered: "30.00" }, "actor")
		await service.create({ ...input, amountTendered: "50.00" }, "actor")
		state.returns.push({
			salesInvoiceId: 5,
			returnAmount: "40.00",
			linkedRefundId: null,
			returnedAt: new Date(),
			reversalJournalEntryId: 80,
		})
		jest
			.spyOn(service as any, "getPaymentRow")
			.mockImplementation(async id => state.payments.find(row => row.id === id))
		await service.reverse({ id: payment20.id }, "actor")
		expect(state.invoice).toMatchObject({ amountPaid: "80.00", balanceDue: "0.00", status: "paid" })
		await service.reverse({ id: payment30.id }, "actor")
		expect(state.invoice).toMatchObject({
			amountPaid: "50.00",
			balanceDue: "10.00",
			status: "partially_paid",
		})
	})

	it.each([false, true])(
		"counts posted standalone refunds and counts posted return/refund pairs once (paired=%s)",
		async paired => {
			const { service, state } = fixture()
			state.refunds.push({
				id: 9,
				salesInvoiceId: 5,
				refundAmount: "40.00",
				refundedAt: new Date(),
				reversalJournalEntryId: 90,
			})
			if (paired)
				state.returns.push({
					salesInvoiceId: 5,
					returnAmount: "40.00",
					linkedRefundId: 9,
					returnedAt: new Date(),
					reversalJournalEntryId: 80,
				})
			await service.create({ ...input, amountTendered: "60.00" }, "actor")
			expect(state.invoice).toMatchObject({
				amountPaid: "60.00",
				balanceDue: "0.00",
				status: "paid",
			})
		}
	)

	it("ignores pending/unlinked postings and foreign invoice adjustments without erasing a posted refund through a pending return link", async () => {
		const { service, state } = fixture()
		state.refunds.push(
			{
				id: 9,
				salesInvoiceId: 5,
				refundAmount: "20.00",
				refundedAt: new Date(),
				reversalJournalEntryId: 90,
			},
			{
				id: 10,
				salesInvoiceId: 5,
				refundAmount: "70.00",
				refundedAt: new Date(),
				reversalJournalEntryId: null,
			}
		)
		state.returns.push(
			{
				salesInvoiceId: 5,
				returnAmount: "20.00",
				linkedRefundId: 9,
				returnedAt: new Date(0),
				reversalJournalEntryId: null,
			},
			{
				salesInvoiceId: 5,
				returnAmount: "70.00",
				linkedRefundId: null,
				returnedAt: new Date(),
				reversalJournalEntryId: null,
			},
			{
				salesInvoiceId: 999,
				returnAmount: "500.00",
				linkedRefundId: null,
				returnedAt: new Date(),
				reversalJournalEntryId: 99,
			}
		)
		await service.create({ ...input, amountTendered: "80.00" }, "actor")
		expect(state.invoice).toMatchObject({ amountPaid: "80.00", balanceDue: "0.00", status: "paid" })
	})

	it("ignores rejected adjustments and does not let a rejected return suppress a posted refund", async () => {
		const { service, state } = fixture()
		state.returns.push({
			salesInvoiceId: 5,
			returnAmount: "20.00",
			linkedRefundId: 9,
			returnedAt: new Date(),
			reversalJournalEntryId: 80,
			reason: "[REJECTED] Legacy return",
		})
		state.refunds.push(
			{
				id: 9,
				salesInvoiceId: 5,
				refundAmount: "20.00",
				refundedAt: new Date(),
				reversalJournalEntryId: 90,
				reason: "Posted refund",
			},
			{
				id: 10,
				salesInvoiceId: 5,
				refundAmount: "70.00",
				refundedAt: new Date(),
				reversalJournalEntryId: 91,
				reason: "[REJECTED] Legacy refund",
			}
		)
		await service.create({ ...input, amountTendered: "80.00" }, "actor")
		expect(state.invoice).toMatchObject({ amountPaid: "80.00", balanceDue: "0.00", status: "paid" })
	})

	it.each([null, 2])(
		"queries adjustments through the locked invoice company and branch %s",
		async branchId => {
			const { service, state, reads, locks } = fixture()
			Object.assign(state.invoice, { branchId })
			await service.create(input, "actor")
			const adjustmentQueries = reads.filter(
				read => read.table === salesReturns || read.table === refundTransactions
			)
			expect(adjustmentQueries.length).toBeGreaterThan(0)
			for (const query of adjustmentQueries) {
				expect(query.sql).toContain('"sales_invoice"."company_id" =')
				expect(query.params).toContain("company-a")
				expect(query.params).toContain(5)
				expect(query.sql).toContain(
					branchId === null
						? '"sales_invoice"."branch_id" is null'
						: '"sales_invoice"."branch_id" ='
				)
				if (branchId !== null) expect(query.params).toContain(branchId)
				expect(query.sql).toContain("is not null")
			}
			expect(locks).toContain(salesInvoices)
		}
	)
})

describe("original customer receipt date", () => {
	it("uses the explicit Philippine day in the payment, canonical journal, book and receipt snapshot", async () => {
		const { service, state, canonical } = fixture()
		await service.create(
			{ ...input, referenceNo: "SOURCE-RECEIPT", receivedDate: "2025-01-02" },
			"actor"
		)
		const expected = new Date("2025-01-01T16:00:00Z")
		expect(state.payments[0]?.receivedAt).toEqual(expected)
		expect(state.books[0]?.documentDate).toEqual(expected)
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ entryDate: expected })
		)
		expect(state.documents.find(row => row.kind === "payment")?.payment.receivedAt).toEqual(
			expected
		)
		expect(JSON.parse(state.payments[0]!.ewalletProvider)).toMatchObject({
			receivedDate: "2025-01-02",
		})
		await service.create(
			{ ...input, referenceNo: "SOURCE-RECEIPT", receivedDate: "2025-01-02" },
			"actor"
		)
		expect(state.payments).toHaveLength(1)
		await expect(
			service.create(
				{ ...input, referenceNo: "SOURCE-RECEIPT", receivedDate: "2025-01-03" },
				"actor"
			)
		).rejects.toThrow("different payment details")
	})
	it.each(["", "2025-02-30", "2999-01-01"])(
		"rejects explicit invalid/future date %s without writes",
		async receivedDate => {
			const { service, state, canonical } = fixture()
			await expect(service.create({ ...input, receivedDate }, "actor")).rejects.toThrow()
			expect(state.payments).toHaveLength(0)
			expect(state.books).toHaveLength(0)
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		}
	)
})

it.each([undefined, "   "])(
	"requires an original source reference for a past cash receipt (%s)",
	async referenceNo => {
		const { service, state, canonical } = fixture()
		await expect(
			service.create({ ...input, receivedDate: "2025-01-02", referenceNo }, "actor")
		).rejects.toThrow("original receipt or source reference")
		expect(state.payments).toHaveLength(0)
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	}
)

it("rejects collections dated before the source invoice day", async () => {
	const { service, state, canonical } = fixture()
	state.invoice.transactionDate = new Date("2025-01-02T16:00:00Z")
	await expect(
		service.create({ ...input, receivedDate: "2025-01-02", referenceNo: "SOURCE-REF" }, "actor")
	).rejects.toThrow("cannot precede")
	expect(state.payments).toHaveLength(0)
	expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
})
it("requires explicit date/reference and reviewed outstanding balance for historical collections", async () => {
	const { service, state, canonical } = fixture()
	Object.assign(state.invoice, {
		recordOrigin: "historical",
		historicalFactsConfirmed: true,
		historicalReceivableConfirmed: false,
	})
	await expect(
		service.create({ ...input, receivedDate: "2025-01-02", referenceNo: "SOURCE-REF" }, "actor")
	).rejects.toThrow("Review historical")
	Object.assign(state.invoice, { historicalReceivableConfirmed: true })
	await expect(service.create({ ...input, referenceNo: "SOURCE-REF" }, "actor")).rejects.toThrow(
		"actual received date"
	)
	await expect(service.create({ ...input, receivedDate: "2025-01-02" }, "actor")).rejects.toThrow(
		"source reference"
	)
	expect(state.payments).toHaveLength(0)
	expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
})

function journalBalance(lines: Array<{ debit: number; credit: number }>) {
	return {
		debit: lines.reduce((sum, line) => sum + line.debit, 0),
		credit: lines.reduce((sum, line) => sum + line.credit, 0),
	}
}

it("splits a cash collection and creditable withholding against the full receivable", async () => {
	const { service, state, canonical, reads } = fixture()
	Object.assign(state.invoice, {
		netAmount: "112000.00",
		balanceDue: "112000.00",
		withholdingTax: "2000.00",
	})
	jest.mocked(ensureInvoicePostingAccount).mockClear()
	await service.create(
		{
			...input,
			amountTendered: "110000.00",
			amountApplied: "110000.00",
			withholdingApplied: "2000.00",
		},
		"actor"
	)
	expect(state.invoice).toMatchObject({
		amountPaid: "112000.00",
		balanceDue: "0.00",
		status: "paid",
	})
	expect(state.payments[0]).toMatchObject({ amount: "110000.00" })
	expect(JSON.parse(state.payments[0].ewalletProvider)).toMatchObject({
		withholdingApplied: "2000.00",
		amountTendered: "110000.00",
	})
	expect(state.books[0]).toMatchObject({ grossAmount: "110000.00" })
	const lines = canonical.postWithinTransaction.mock.calls[0][1].lines
	expect(lines).toEqual([
		expect.objectContaining({ primaryAccountId: 1010, debit: 110000, credit: 0 }),
		expect.objectContaining({ primaryAccountId: 1150, debit: 2000, credit: 0 }),
		expect.objectContaining({ primaryAccountId: 1100, debit: 0, credit: 112000 }),
	])
	expect(journalBalance(lines)).toEqual({ debit: 112000, credit: 112000 })
	expect(ensureInvoicePostingAccount).toHaveBeenCalledWith(
		expect.anything(),
		"company-a",
		"1150",
		"creditable withholding tax"
	)
	const withholdingQuery = reads.find(
		read => read.table === salesPayments && read.sql.includes("reversal_journal_entry_id")
	)
	expect(withholdingQuery?.sql).toContain('"sales_invoice"."company_id"')
	expect(withholdingQuery?.params).toEqual(expect.arrayContaining(["company-a", 5, "posted"]))
	expect(withholdingQuery?.sql).toContain('"sales_invoice"."branch_id" is null')
})

it("rejects withholding above the invoice and above the amount still unsettled", async () => {
	const { service, state, canonical } = fixture()
	Object.assign(state.invoice, {
		netAmount: "112000.00",
		balanceDue: "112000.00",
		withholdingTax: "2000.00",
	})
	await expect(
		service.create(
			{
				...input,
				amountTendered: "110000.00",
				amountApplied: "110000.00",
				withholdingApplied: "2000.01",
			},
			"actor"
		)
	).rejects.toThrow("unsettled withholding")
	await expect(
		service.create({ ...input, amountTendered: "1000.00", withholdingApplied: "1.001" }, "actor")
	).rejects.toThrow("two decimal places")
	expect(state.payments).toHaveLength(0)
	expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	await service.create(
		{
			...input,
			amountTendered: "1000.00",
			amountApplied: "1000.00",
			withholdingApplied: "1500.00",
			referenceNo: "PARTIAL-CWT",
		},
		"actor"
	)
	expect(state.invoice).toMatchObject({ amountPaid: "2500.00", balanceDue: "109500.00" })
	await expect(
		service.create(
			{
				...input,
				amountTendered: "1000.00",
				amountApplied: "1000.00",
				withholdingApplied: "500.01",
				referenceNo: "PARTIAL-CWT-OVER",
			},
			"actor"
		)
	).rejects.toThrow("unsettled withholding")
	expect(state.payments).toHaveLength(1)
	expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
})

it("reverses both the cash and creditable withholding lines and restores the receivable", async () => {
	const { service, tx, canonical, state, reads } = fixture()
	Object.assign(state.invoice, {
		netAmount: "112000.00",
		balanceDue: "112000.00",
		withholdingTax: "2000.00",
		branchId: 4,
	})
	const original = await service.createWithinTransaction(
		tx,
		{
			...input,
			amountTendered: "110000.00",
			amountApplied: "110000.00",
			withholdingApplied: "2000.00",
		},
		"actor"
	)
	const withholdingQuery = reads.find(
		read => read.table === salesPayments && read.sql.includes("reversal_journal_entry_id")
	)
	expect(withholdingQuery?.sql).toContain('"sales_invoice"."branch_id" =')
	expect(withholdingQuery?.params).toEqual(expect.arrayContaining(["company-a", 4]))
	jest
		.spyOn(service as any, "getPaymentRow")
		.mockImplementation(async id => state.payments.find(row => row.id === id))
	await service.reverse({ id: original.id }, "actor")
	expect(state.invoice).toMatchObject({
		amountPaid: "0.00",
		balanceDue: "112000.00",
		status: "posted",
	})
	const reversal = canonical.postWithinTransaction.mock.calls[1][1]
	expect(reversal.lines).toEqual([
		expect.objectContaining({ primaryAccountId: 1100, debit: 112000, credit: 0 }),
		expect.objectContaining({ primaryAccountId: 1010, debit: 0, credit: 110000 }),
		expect.objectContaining({ primaryAccountId: 1150, debit: 0, credit: 2000 }),
	])
	expect(journalBalance(reversal.lines)).toEqual({ debit: 112000, credit: 112000 })
	expect(state.books.map(row => row.grossAmount)).toEqual(["110000.00", "-110000.00"])
	await service.createWithinTransaction(
		tx,
		{
			...input,
			amountTendered: "110000.00",
			amountApplied: "110000.00",
			withholdingApplied: "2000.00",
			referenceNo: "AFTER-REVERSE",
		},
		"actor"
	)
	expect(state.invoice).toMatchObject({
		amountPaid: "112000.00",
		balanceDue: "0.00",
		status: "paid",
	})
})
