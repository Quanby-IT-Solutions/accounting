import { salesInvoiceLines, salesInvoices } from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

function fixture() {
	const state = {
		invoice: {
			id: 5,
			companyId: "company-a",
			invoiceNo: "SI-5",
			transactionNo: "TXN-5",
			documentType: "sales_invoice",
			status: "draft",
			salesType: "cash",
			amountPaid: "0.00",
			netAmount: "100.00",
			canonicalJournalEntryId: null,
		} as any,
		books: [] as any[],
		journals: [] as any[],
		collections: [] as any[],
		documents: [] as any[],
	}
	const line = {
		productServiceId: 1,
		unit: "PCS",
		description: "Test item",
		quantity: "1",
		unitPrice: "100.00",
		discountAmount: "0.00",
		taxConfigId: 2,
		vatInclusive: false,
	}
	const locks: unknown[] = []
	const tx = {
		execute: jest.fn(),
		select: () => {
			let table: unknown
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: () => query,
				limit: () => query,
				for: async () => {
					locks.push(table)
					return [state.invoice]
				},
				orderBy: async () => (table === salesInvoiceLines ? [line] : []),
			}
			return query
		},
		update: (table: unknown) => ({
			set: (value: any) => ({
				where: async () => {
					if (table === salesInvoices) Object.assign(state.invoice, value)
				},
			}),
		}),
		insert: () => ({
			values: async (value: any) => {
				state.books.push(value)
			},
		}),
	}
	let insideTransaction = false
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
	const canonical = {
		postWithinTransaction: jest.fn(async (client: unknown, value: any) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.journals.push(value)
			return { journalEntryId: 77 }
		}),
	}
	const payments = {
		createWithinTransaction: jest.fn(async (client: unknown, value: any) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.collections.push(value)
			Object.assign(state.invoice, { status: "paid", amountPaid: "100.00", balanceDue: "0.00" })
			return { id: 10 }
		}),
	}
	const archive = {
		captureInvoice: jest.fn(async (client: unknown, id: number, event: string) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			state.documents.push({ id, event, invoice: structuredClone(state.invoice) })
		}),
	}
	const service = new SalesInvoiceOfficialReceiptService(
		canonical as never,
		payments as never,
		archive as never
	)
	Object.defineProperty(service, "db", { value: { transaction } })
	jest.spyOn(service as any, "getInvoiceRow").mockImplementation(async () => state.invoice)
	jest.spyOn(service as any, "assertCompany").mockResolvedValue(undefined)
	jest.spyOn(service, "assertInvoiceScope").mockResolvedValue(undefined)
	jest.spyOn(service as any, "assertPostingPreconditions").mockResolvedValue(undefined)
	jest.spyOn(service as any, "computeTotals").mockResolvedValue({
		grossAmount: "100.00",
		lines: [{ ...line, lineNo: 1, taxType: "non_vat" }],
		sellerVatRegistrationType: "non_vat",
		netAmount: "100.00",
		discountAmount: "0.00",
		vatableAmount: "0.00",
		zeroRatedAmount: "0.00",
		vatExemptAmount: "100.00",
		outputVatAmount: "0.00",
	})
	jest.spyOn(service as any, "buildPostingAggregates").mockResolvedValue([
		{ accountId: 1100, debit: "100.00", credit: "0.00" },
		{ accountId: 4000, debit: "0.00", credit: "100.00" },
	])
	jest.spyOn(service, "get").mockImplementation(async () => ({ ...state.invoice }) as never)
	return { service, payments, canonical, archive, transaction, state, tx, locks }
}

describe("invoice to journal posting transaction", () => {
	it("rolls back issued status and accounting writes when durable invoice capture fails", async () => {
		const { service, archive, state, payments } = fixture()
		archive.captureInvoice.mockRejectedValueOnce(new Error("archive schema unavailable"))
		await expect(service.post(5, "actor")).rejects.toThrow("archive schema unavailable")
		expect(state.invoice.status).toBe("draft")
		expect(state.invoice.canonicalJournalEntryId).toBeNull()
		expect(state.books).toHaveLength(0)
		expect(state.journals).toHaveLength(0)
		expect(state.documents).toHaveLength(0)
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
	})
	it("allocates a twelve-digit number for a legacy draft with an unassigned invoice number", async () => {
		const { service, state, tx } = fixture()
		state.invoice.invoiceNo = ""
		tx.execute.mockResolvedValue({
			rows: [{ id: 1, nextNo: "123456789012", endNo: "123456789099", invoiceNumberDigits: 12 }],
		})
		expect(await service.post(5)).toMatchObject({ invoiceNo: "123456789012" })
		expect(tx.execute).toHaveBeenCalledTimes(1)
	})

	it("preserves a draft's assigned number without allocating or reformatting it", async () => {
		const { service, state, tx } = fixture()
		state.invoice.invoiceNo = "000005"
		expect(await service.post(5)).toMatchObject({ invoiceNo: "000005" })
		expect(tx.execute).not.toHaveBeenCalled()
	})

	it("commits a cash invoice, sales book, and cash collection together", async () => {
		const { service, state, payments, archive, transaction, locks, tx } = fixture()
		const result = await service.post(5, "actor")
		expect(result.status).toBe("paid")
		expect(archive.captureInvoice).toHaveBeenCalledWith(tx, 5, "invoice_posted", "actor")
		expect(state.documents).toEqual([
			expect.objectContaining({
				event: "invoice_posted",
				invoice: expect.objectContaining({
					status: "posted",
					amountPaid: "0.00",
					balanceDue: "100.00",
				}),
			}),
		])
		expect(state.books).toHaveLength(1)
		expect(state.journals).toHaveLength(1)
		expect(state.collections).toHaveLength(1)
		expect(locks).toEqual([salesInvoices])
		expect(transaction).toHaveBeenCalledTimes(1)
		expect(payments.createWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				salesInvoiceId: 5,
				amountApplied: "100.00",
				referenceNo: "AUTO-CASH-5",
			}),
			"actor",
			{ idempotentReference: true }
		)
	})

	it("rolls back invoice and book posting when the cash collection cannot be journaled, allowing retry", async () => {
		const { service, payments, state } = fixture()
		payments.createWithinTransaction.mockRejectedValueOnce(new Error("cash account unavailable"))
		await expect(service.post(5, "actor")).rejects.toThrow("cash account unavailable")
		expect(state.invoice.status).toBe("draft")
		expect(state.invoice.canonicalJournalEntryId).toBeNull()
		expect(state.books).toHaveLength(0)
		expect(state.journals).toHaveLength(0)
		await service.post(5, "actor")
		expect(state.invoice.status).toBe("paid")
		expect(state.books).toHaveLength(1)
		expect(state.journals).toHaveLength(1)
	})

	it("does not post or collect twice after a successful cash invoice retry", async () => {
		const { service, payments, canonical, archive, state } = fixture()
		await service.post(5, "actor")
		await service.post(5, "actor")
		expect(archive.captureInvoice).toHaveBeenCalledTimes(1)
		expect(canonical.postWithinTransaction).toHaveBeenCalledTimes(1)
		expect(payments.createWithinTransaction).toHaveBeenCalledTimes(1)
		expect(state.books).toHaveLength(1)
	})

	it("posts a credit invoice to sales and receivables without inventing a collection", async () => {
		const { service, state, payments } = fixture()
		state.invoice.salesType = "credit"
		await service.post(5, "actor")
		expect(state.invoice.status).toBe("posted")
		expect(state.books).toHaveLength(1)
		expect(state.collections).toHaveLength(0)
		expect(payments.createWithinTransaction).not.toHaveBeenCalled()
	})
})
