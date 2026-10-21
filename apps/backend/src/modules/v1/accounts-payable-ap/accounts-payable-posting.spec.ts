import { BadRequestException } from "@nestjs/common"
import { getTableName } from "drizzle-orm"

import { AccountsPayableService } from "./accounts-payable-ap.service"

type Write = { operation: string; table: string; values: any }

function transactionFixture(rows: Record<string, any[]> = {}) {
	const pending: Write[] = []
	const committed: Write[] = []
	const locks: string[] = []
	let sequence = 40
	const tx: any = {
		execute: jest.fn().mockResolvedValue([]),
		select: jest.fn(() => ({
			from(table: any) {
				const name = getTableName(table)
				const result = rows[name] ?? []
				const query: any = {
					where: () => query,
					limit: () => query,
					orderBy: () => query,
					for: (mode: string) => {
						locks.push(`${name}:${mode}`)
						return query
					},
					then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
				}
				return query
			},
		})),
		insert: jest.fn((table: any) => ({
			values(values: any) {
				const name = getTableName(table)
				pending.push({ operation: "insert", table: name, values })
				const result = [{ id: ++sequence, ...values }]
				const query: any = {
					returning: async () => result,
					onConflictDoUpdate: async () => result,
					then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
				}
				return query
			},
		})),
		update: jest.fn((table: any) => ({
			set: (values: any) => ({
				where: async () =>
					pending.push({ operation: "update", table: getTableName(table), values }),
			}),
		})),
	}
	const db = {
		transaction: jest.fn(async (callback: (client: any) => Promise<any>) => {
			try {
				const result = await callback(tx)
				committed.push(...pending)
				return result
			} catch (error) {
				pending.splice(0)
				throw error
			}
		}),
	}
	return { tx, db, pending, committed, locks }
}

const baseInvoice = {
	id: 7,
	companyId: "company-a",
	branchId: null,
	supplierId: 3,
	invoiceNo: "SUP-007",
	invoiceDate: new Date("2026-10-21T00:00:00Z"),
	approvalStatus: "approved",
	postingStatus: "posted",
	journalEntryId: 301,
	grossAmount: "1000.00",
	taxAmount: "120.00",
	totalAmount: "1120.00",
	amountPaid: "0.00",
	balanceDue: "1120.00",
}
const baseVoucher = {
	id: 9,
	companyId: "company-a",
	branchId: null,
	supplierInvoiceId: 7,
	voucherNo: "DV-2026-000009",
	status: "approved",
	amount: "100.00",
	paymentMethod: "cash",
	paymentReference: "request-001",
	paymentJournalEntryId: 302,
}
function service(fixture = transactionFixture()) {
	const target: any = Object.create(AccountsPayableService.prototype)
	target.db = fixture.db
	target.resolveUserWorkspace = jest
		.fn()
		.mockResolvedValue({ companyId: "company-a", branchId: null })
	target.getSupplier = jest
		.fn()
		.mockResolvedValue({ id: 3, name: "Supplier", tin: "000-000-000-000", address: "Test address" })
	target.getInvoiceRow = jest.fn().mockResolvedValue({ ...baseInvoice })
	target.getVoucherRow = jest.fn().mockResolvedValue({ ...baseVoucher })
	target.getInvoice = jest.fn(async (id: number) => ({ id }))
	target.getVoucher = jest.fn(async (id: number) => ({ id }))
	target.writeAudit = jest.fn().mockResolvedValue(undefined)
	target.accountMap = jest
		.fn()
		.mockResolvedValue({ expense: 50, inputTax: 13, apControl: 21, cash: 10 })
	target.canonicalPosting = {
		postWithinTransaction: jest.fn().mockResolvedValue({ journalEntryId: 301 }),
	}
	return target
}

const sourceInput = {
	supplierId: 3,
	invoiceNo: "SUP-NEW",
	invoiceDate: "2026-10-21",
	hasReceipt: true,
	lines: [{ description: "Paper", quantity: 2, unitCost: 500, taxAmount: 120 }],
}

describe("AP source-to-journal transaction safety", () => {
	it("commits a purchase invoice, canonical journal and linked purchase-book row together", async () => {
		const fixture = transactionFixture({
			suppliers: [{ name: "Supplier", tin: "000", address: "Test address" }],
			ap_supplier_invoice_lines: [{ description: "Paper" }],
		})
		const target = service(fixture)
		await target.createInvoice(sourceInput, "actor-a")
		expect(fixture.db.transaction).toHaveBeenCalledTimes(1)
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				sourceModule: "accounts-payable",
				sourceDocumentType: "ap_supplier_invoice",
				sourceReference: "SUP-NEW",
				lines: expect.arrayContaining([
					{ primaryAccountId: 21, debit: 0, credit: 1120, memo: "AP control" },
				]),
			})
		)
		const book = fixture.committed.find(write => write.table === "looseleaf_source_documents")
		expect(book?.values).toMatchObject({
			journalKind: "purchases_book",
			postingStatus: "posted",
			canonicalJournalEntryId: 301,
			grossAmount: "1120.00",
			vatRate: "0.120000",
		})
		expect(
			fixture.committed.some(
				write => write.table === "ap_supplier_invoices" && write.values.postingStatus === "posted"
			)
		).toBe(true)
	})

	it("rolls back source invoice and lines when canonical posting fails", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		target.canonicalPosting.postWithinTransaction.mockRejectedValue(
			new BadRequestException("Accounting period is closed")
		)
		await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow(
			"Accounting period is closed"
		)
		expect(fixture.committed).toEqual([])
		expect(target.getInvoice).not.toHaveBeenCalled()
	})

	it("checks supplier invoice duplicates under the transaction lock and scopes them to company", async () => {
		const fixture = transactionFixture({ ap_supplier_invoices: [{ id: 17 }] })
		const target = service(fixture)
		await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow(
			"Duplicate supplier invoice"
		)
		expect(fixture.tx.execute).toHaveBeenCalledTimes(1)
		expect(fixture.committed).toEqual([])
	})

	it("can post a legacy unposted invoice through the same transactional book writer", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, postingStatus: "unposted", journalEntryId: null }],
		})
		const target = service(fixture)
		await target.postInvoice({ id: 7 }, "actor-a")
		expect(fixture.locks).toEqual(["ap_supplier_invoices:update"])
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({ postingStatus: "posted", canonicalJournalEntryId: 301 })
	})

	it("does not create a second canonical entry when an already-posted invoice is retried", async () => {
		const fixture = transactionFixture({ ap_supplier_invoices: [baseInvoice] })
		const target = service(fixture)
		await target.postInvoice({ id: 7 }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(fixture.committed).toEqual([])
	})
})

describe("AP disbursement balance and retry safety", () => {
	it("posts a partial cash payment, its CDJ row and the payable balance in one transaction", async () => {
		const fixture = transactionFixture({ ap_supplier_invoices: [baseInvoice] })
		const target = service(fixture)
		await target.createVoucher(
			{ supplierInvoiceId: 7, amount: 100, paymentMethod: "cash", payImmediately: true },
			"actor-a"
		)
		expect(target.accountMap).toHaveBeenCalledWith(fixture.tx, "company-a", "cash")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				sourceDocumentType: "ap_voucher_payment",
				lines: [
					{ primaryAccountId: 21, debit: 100, credit: 0, memo: "AP control" },
					{ primaryAccountId: 10, debit: 0, credit: 100, memo: "Cash / bank" },
				],
			})
		)
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({
			journalKind: "cash_disbursements",
			grossAmount: "100.00",
			canonicalJournalEntryId: 301,
		})
		expect(
			fixture.committed.find(write => write.table === "ap_supplier_invoices")?.values
		).toMatchObject({ amountPaid: "100.00", balanceDue: "1020.00" })
	})

	it("rolls back a voucher if its journal cannot be posted", async () => {
		const fixture = transactionFixture({ ap_supplier_invoices: [baseInvoice] })
		const target = service(fixture)
		target.canonicalPosting.postWithinTransaction.mockRejectedValue(
			new BadRequestException("Missing account")
		)
		await expect(
			target.createVoucher(
				{ supplierInvoiceId: 7, amount: 100, paymentMethod: "cash", payImmediately: true },
				"actor-a"
			)
		).rejects.toThrow("Missing account")
		expect(fixture.committed).toEqual([])
	})

	it("never turns an old reversed payment reference into a fresh payment", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, status: "reversed" }],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{
					supplierInvoiceId: 7,
					amount: 100,
					paymentMethod: "cash",
					paymentReference: "request-001",
					payImmediately: true,
				},
				"actor-a"
			)
		).rejects.toThrow("cancelled or reversed voucher")
		expect(fixture.committed).toEqual([])
	})

	it("uses the locked current invoice balance, rejecting a stale concurrent overpayment", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, amountPaid: "1100", balanceDue: "20" }],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{ supplierInvoiceId: 7, amount: 100, paymentMethod: "cash", payImmediately: true },
				"actor-a"
			)
		).rejects.toThrow("exceeds")
		expect(fixture.locks).toEqual(["ap_supplier_invoices:update"])
		expect(fixture.committed).toEqual([])
	})

	it("reuses an already-paid voucher for the same invoice and payment reference", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, balanceDue: "0", amountPaid: "1120" }],
			ap_vouchers: [{ ...baseVoucher, amount: "1120", status: "paid" }],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{
					supplierInvoiceId: 7,
					amount: 1120,
					paymentMethod: "cash",
					paymentReference: "request-001",
					payImmediately: true,
				},
				"actor-a"
			)
		).resolves.toEqual({ id: 9 })
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("rejects changed payment details on a reused reference", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [baseInvoice],
			ap_vouchers: [baseVoucher],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{
					supplierInvoiceId: 7,
					amount: 200,
					paymentMethod: "cash",
					paymentReference: "request-001",
					payImmediately: true,
				},
				"actor-a"
			)
		).rejects.toThrow("different payment details")
		expect(fixture.committed).toEqual([])
	})

	it("locks invoice before voucher and ignores a duplicate payment submission", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, status: "paid" }],
		})
		const target = service(fixture)
		await target.payVoucher({ id: 9, amount: 100 }, "actor-a")
		expect(fixture.locks).toEqual(["ap_supplier_invoices:update", "ap_vouchers:update"])
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("validates a voucher payment against the balance read after locking", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, balanceDue: "30" }],
			ap_vouchers: [baseVoucher],
		})
		const target = service(fixture)
		await expect(target.payVoucher({ id: 9, amount: 100 }, "actor-a")).rejects.toThrow("exceeds")
		expect(fixture.committed).toEqual([])
	})

	it("does not reverse a paid voucher twice after reloading its locked status", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, status: "reversed" }],
		})
		const target = service(fixture)
		await target.reverseVoucher({ id: 9 }, "actor-a")
		expect(fixture.locks).toEqual(["ap_supplier_invoices:update", "ap_vouchers:update"])
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("writes a negative disbursement reversal even if a legacy original book link is missing", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, amountPaid: "100", balanceDue: "1020" }],
			ap_vouchers: [{ ...baseVoucher, status: "paid" }],
		})
		const target = service(fixture)
		await target.reverseVoucher({ id: 9 }, "actor-a")
		const book = fixture.committed.find(write => write.table === "looseleaf_source_documents")
		expect(book?.values).toMatchObject({
			grossAmount: "-100.00",
			sourceModule: "accounts-payable-reversal",
			reversalOfId: null,
			vatRate: "0.120000",
		})
		expect(
			fixture.committed.find(write => write.table === "ap_supplier_invoices")?.values
		).toMatchObject({ amountPaid: "0.00", balanceDue: "1120.00" })
	})

	it("rejects non-settlement payment methods and invalid amounts before journal writes", async () => {
		const target = service()
		await expect(
			target.createVoucher({ supplierInvoiceId: 7, paymentMethod: "on_account" }, "actor-a")
		).rejects.toThrow("Choose cash")
		expect(() => target.paymentAmount(Number.NaN, baseInvoice)).toThrow("greater than zero")
		expect(() => target.paymentAmount(-5, baseInvoice)).toThrow("greater than zero")
	})

	it("blocks cancelling an invoice paid by a concurrent transaction before the lock", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [{ ...baseInvoice, amountPaid: "100", balanceDue: "1020" }],
		})
		const target = service(fixture)
		await expect(target.cancelInvoice({ id: 7 }, "actor-a")).rejects.toThrow(
			"reverse the voucher first"
		)
		expect(fixture.locks).toEqual(["ap_supplier_invoices:update"])
		expect(fixture.committed).toEqual([])
	})

	it("rejects invalid line costs and tax values instead of silently turning them into zero", async () => {
		const target = service()
		expect(() =>
			target.assertLines([{ description: "Paper", quantity: 1, unitCost: Number.NaN }])
		).toThrow("Unit cost")
		expect(() =>
			target.assertLines([{ description: "Paper", quantity: 1, unitCost: 100, taxAmount: -12 }])
		).toThrow("Tax amount")
	})
})

describe("AP account and book accuracy", () => {
	it("keeps a voucher's original document number when it is paid in a later year", async () => {
		const fixture = transactionFixture({
			ap_supplier_invoices: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, voucherNo: "DV-2020-000009" }],
		})
		const target = service(fixture)
		await target.payVoucher({ id: 9 }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({ sourceReference: "DV-2020-000009" })
		)
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
				.referenceNo
		).toContain("DV-2020-000009")
	})

	it("uses cash1010 for cash and bank1020 for noncash, requiring only the accessed mappings", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 1, accountCode: "1010" },
				{ id: 2, accountCode: "1020" },
			],
		})
		const target: any = Object.create(AccountsPayableService.prototype)
		const cash = await target.accountMap(fixture.tx, "company-a", "cash")
		const bank = await target.accountMap(fixture.tx, "company-a", "bank_transfer")
		expect(cash.cash).toBe(1)
		expect(bank.cash).toBe(2)
		expect(() => cash.expense).toThrow("5020")
	})

	it("uses the source invoice tax rate rather than imposing12percent on every payment", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		await target.createCashDisbursementRecord(fixture.tx, {
			invoice: { ...baseInvoice, grossAmount: "1000", taxAmount: "50" },
			voucherId: 9,
			amount: 525,
			createdById: "actor-a",
			canonicalJournalEntryId: 301,
		})
		expect(fixture.pending[0]?.values).toMatchObject({ vatRate: "0.050000", grossAmount: "525.00" })
	})
})
