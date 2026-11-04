import { PgDialect } from "drizzle-orm/pg-core"

import { looseleafSourceDocuments, salesInvoices, salesPayments } from "@repo/db/schema"

import { PaymentsService } from "./payments.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const invoiceSeed = {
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
	}
	const locks: unknown[] = []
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
				limit: jest.fn(() => query),
				for: jest.fn(() => {
					locks.push(table)
					return query
				}),
				then(resolve: (value: unknown[]) => unknown) {
					const params = filter ? dialect.sqlToQuery(filter).params : []
					const rows =
						table === salesInvoices
							? [state.invoice]
							: table === salesPayments
								? state.payments.filter(
										row => params.includes(row.referenceNo) && params.includes(row.status)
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
	return { service, tx, transaction, canonical, archive, state, locks }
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
})
