import { BadRequestException } from "@nestjs/common"
import { getTableName } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	ApLineSchema,
	CreateApSupplierInvoiceSchema,
} from "../../../../../../packages/contracts/src/modules/v1/accounts-payable-ap/accounts-payable-ap.schema"
import { AccountsPayableService } from "./accounts-payable-ap.service"

type Write = { operation: string; table: string; values: any }

function transactionFixture(rows: Record<string, any[]> = {}) {
	const pending: Write[] = []
	const committed: Write[] = []
	const locks: string[] = []
	const conditions: Array<{ table: string; condition: unknown }> = []
	let sequence = 40
	const tx: any = {
		execute: jest.fn().mockResolvedValue([]),
		select: jest.fn(() => ({
			from(table: any) {
				const name = getTableName(table)
				const result = rows[name] ?? []
				const query: any = {
					innerJoin: () => query,
					where: (condition: unknown) => {
						conditions.push({ table: name, condition })
						return query
					},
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
	return { tx, db, pending, committed, locks, conditions }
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
const paymentProofBytes = Buffer.from("%PDF-1.4 payment confirmation")
const paymentProof = {
	proofAttachmentKey: "companies/company-a/payment-proofs/11111111-1111-4111-8111-111111111111.pdf",
	proofAttachmentFileName: "payment-confirmation.pdf",
	proofAttachmentMimeType: "application/pdf",
	proofAttachmentSize: paymentProofBytes.length,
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
	target.buyerVatRegistration = jest.fn().mockResolvedValue("vat")
	target.postedJournalLines = jest.fn(async (_tx, _companyId, entryId) =>
		entryId === 302
			? [
					{ accountId: 21, debit: 100, credit: 0, memo: "AP control" },
					{ accountId: 10, debit: 0, credit: 100, memo: "Cash / bank" },
				]
			: [
					{ accountId: 50, debit: 1000, credit: 0, memo: "Inventory / expense" },
					{ accountId: 13, debit: 120, credit: 0, memo: "Input tax" },
					{ accountId: 21, debit: 0, credit: 1120, memo: "AP control" },
				]
	)
	target.canonicalPosting = {
		postWithinTransaction: jest.fn().mockResolvedValue({ journalEntryId: 301 }),
	}
	target.storage = { getFile: jest.fn().mockResolvedValue(paymentProofBytes) }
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
	it("persists normalized optional invoice-line ATCs without rewriting legacy header ATCs", async () => {
		const fixture = transactionFixture({
			suppliers: [{ name: "Supplier", tin: "000", address: "Test address" }],
			purchase_invoice_line: [{ description: "Paper" }],
		})
		const target = service(fixture)
		const parsed = CreateApSupplierInvoiceSchema.parse({
			...sourceInput,
			lines: [{ ...sourceInput.lines[0], atc: " wi010 " }],
		})
		await target.createInvoice(parsed, "actor-a")
		expect(
			fixture.committed.find(write => write.table === "purchase_invoice_line")?.values
		).toMatchObject({ atc: "WI010", lineTotal: "1120.00", taxAmount: "120.00" })
		expect(
			fixture.committed.find(write => write.table === "purchase_invoice")?.values
		).not.toHaveProperty("atc")
	})
	it("retains the nullable ATC through invoice hydration and output validation", async () => {
		const fixture = transactionFixture({
			purchase_invoice_line: [
				{
					id: 31,
					supplierInvoiceId: 7,
					lineNo: 1,
					atc: "WI010",
					description: "Service",
					quantity: "1",
					unitCost: "1000.00",
					taxAmount: "120.00",
					lineTotal: "1120.00",
				},
				{
					id: 32,
					supplierInvoiceId: 7,
					lineNo: 2,
					atc: null,
					description: "Other",
					quantity: "1",
					unitCost: "0.00",
					taxAmount: "0.00",
					lineTotal: "0.00",
				},
			],
		})
		const target = service(fixture)
		target.db = fixture.tx
		const [result] = await target.hydrateInvoices([{ ...baseInvoice, createdAt: new Date() }])
		expect(result.lines.map((line: unknown) => ApLineSchema.parse(line).atc)).toEqual([
			"WI010",
			null,
		])
	})
	it("commits a purchase invoice, canonical journal and linked purchase-book row together", async () => {
		const fixture = transactionFixture({
			suppliers: [{ name: "Supplier", tin: "000", address: "Test address" }],
			purchase_invoice_line: [{ description: "Paper" }],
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
				write => write.table === "purchase_invoice" && write.values.postingStatus === "posted"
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
		const fixture = transactionFixture({ purchase_invoice: [{ id: 17 }] })
		const target = service(fixture)
		await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow(
			"Duplicate supplier invoice"
		)
		expect(fixture.tx.execute).toHaveBeenCalledTimes(1)
		expect(fixture.committed).toEqual([])
	})

	it("can post a legacy unposted invoice through the same transactional book writer", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [{ ...baseInvoice, postingStatus: "unposted", journalEntryId: null }],
		})
		const target = service(fixture)
		await target.postInvoice({ id: 7 }, "actor-a")
		expect(fixture.locks).toEqual(["purchase_invoice:update"])
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({ postingStatus: "posted", canonicalJournalEntryId: 301 })
	})

	it("does not create a second canonical entry when an already-posted invoice is retried", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
		const target = service(fixture)
		await target.postInvoice({ id: 7 }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(fixture.committed).toEqual([])
	})
})

describe("AP disbursement balance and retry safety", () => {
	it("posts a partial cash payment, its CDJ row and the payable balance in one transaction", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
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
			fixture.committed.find(write => write.table === "purchase_invoice")?.values
		).toMatchObject({ amountPaid: "100.00", balanceDue: "1020.00" })
	})

	it("rolls back a voucher if its journal cannot be posted", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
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
			purchase_invoice: [baseInvoice],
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
			purchase_invoice: [{ ...baseInvoice, amountPaid: "1100", balanceDue: "20" }],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{ supplierInvoiceId: 7, amount: 100, paymentMethod: "cash", payImmediately: true },
				"actor-a"
			)
		).rejects.toThrow("exceeds")
		expect(fixture.locks).toEqual(["purchase_invoice:update"])
		expect(fixture.committed).toEqual([])
	})

	it("reuses an already-paid voucher for the same invoice and payment reference", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [{ ...baseInvoice, balanceDue: "0", amountPaid: "1120" }],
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
			purchase_invoice: [baseInvoice],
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
			purchase_invoice: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, status: "paid" }],
		})
		const target = service(fixture)
		await target.payVoucher({ id: 9, amount: 100 }, "actor-a")
		expect(fixture.locks).toEqual(["purchase_invoice:update", "ap_vouchers:update"])
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("validates a voucher payment against the balance read after locking", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [{ ...baseInvoice, balanceDue: "30" }],
			ap_vouchers: [baseVoucher],
		})
		const target = service(fixture)
		await expect(target.payVoucher({ id: 9, amount: 100 }, "actor-a")).rejects.toThrow("exceeds")
		expect(fixture.committed).toEqual([])
	})

	it("does not reverse a paid voucher twice after reloading its locked status", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [baseInvoice],
			ap_vouchers: [{ ...baseVoucher, status: "reversed" }],
		})
		const target = service(fixture)
		await target.reverseVoucher({ id: 9 }, "actor-a")
		expect(fixture.locks).toEqual(["purchase_invoice:update", "ap_vouchers:update"])
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("writes a negative disbursement reversal even if a legacy original book link is missing", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [{ ...baseInvoice, amountPaid: "100", balanceDue: "1020" }],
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
			fixture.committed.find(write => write.table === "purchase_invoice")?.values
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
			purchase_invoice: [{ ...baseInvoice, amountPaid: "100", balanceDue: "1020" }],
		})
		const target = service(fixture)
		await expect(target.cancelInvoice({ id: 7 }, "actor-a")).rejects.toThrow(
			"reverse the voucher first"
		)
		expect(fixture.locks).toEqual(["purchase_invoice:update"])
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
			purchase_invoice: [baseInvoice],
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

describe("AP payment proof persistence and retry safety", () => {
	it("saves verified proof on the voucher without changing the posted amount or payable balance", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
		const target = service(fixture)
		await target.createVoucher(
			{
				supplierInvoiceId: 7,
				amount: 100,
				paymentMethod: "cash",
				payImmediately: true,
				...paymentProof,
			},
			"actor-a"
		)
		expect(target.storage.getFile.mock.invocationCallOrder[0]).toBeLessThan(
			fixture.db.transaction.mock.invocationCallOrder[0]!
		)
		expect(
			fixture.committed.find(write => write.operation === "insert" && write.table === "ap_vouchers")
				?.values
		).toMatchObject({ ...paymentProof, amount: "100.00", supplierInvoiceId: 7 })
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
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
			fixture.committed.find(write => write.table === "purchase_invoice")?.values
		).toMatchObject({ amountPaid: "100.00", balanceDue: "1020.00" })
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({ journalKind: "cash_disbursements", grossAmount: "100.00" })
	})

	it("does not open a financial transaction if payment proof cannot be verified", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
		const target = service(fixture)
		await expect(
			target.createVoucher(
				{
					supplierInvoiceId: 7,
					amount: 100,
					payImmediately: true,
					...paymentProof,
					proofAttachmentSize: 1,
				},
				"actor-a"
			)
		).rejects.toThrow()
		expect(fixture.db.transaction).not.toHaveBeenCalled()
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	for (const operation of ["createVoucher", "payVoucher"] as const) {
		const input =
			operation === "createVoucher"
				? {
						supplierInvoiceId: 7,
						amount: 100,
						paymentMethod: "cash",
						paymentReference: "request-001",
						payImmediately: true,
					}
				: { id: 9, amount: 100 }

		it(`${operation} accepts identical proof retries and omission without rewriting saved proof or reposting`, async () => {
			for (const retryProof of [paymentProof, {}]) {
				const fixture = transactionFixture({
					purchase_invoice: [baseInvoice],
					ap_vouchers: [{ ...baseVoucher, ...paymentProof, status: "paid" }],
				})
				const target = service(fixture)
				await expect(target[operation]({ ...input, ...retryProof }, "actor-a")).resolves.toEqual({
					id: 9,
				})
				expect(fixture.committed).toEqual([])
				expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
				if (!Object.keys(retryProof).length) expect(target.storage.getFile).not.toHaveBeenCalled()
			}
		})

		it(`${operation} refuses replacement proof on the same payment`, async () => {
			for (const status of ["approved", "paid"])
				for (const conflict of [
					{
						proofAttachmentKey: paymentProof.proofAttachmentKey.replace(
							"11111111-1111",
							"22222222-2222"
						),
					},
					{ proofAttachmentFileName: "different-confirmation.pdf" },
				]) {
					const fixture = transactionFixture({
						purchase_invoice: [baseInvoice],
						ap_vouchers: [{ ...baseVoucher, ...paymentProof, status }],
					})
					const target = service(fixture)
					await expect(
						target[operation]({ ...input, ...paymentProof, ...conflict }, "actor-a")
					).rejects.toThrow("different proof document")
					expect(fixture.committed).toEqual([])
					expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
				}
		})

		it(`${operation} can attach proof once to an existing paid voucher without creating another payment`, async () => {
			const fixture = transactionFixture({
				purchase_invoice: [baseInvoice],
				ap_vouchers: [{ ...baseVoucher, status: "paid" }],
			})
			const target = service(fixture)
			await target[operation]({ ...input, ...paymentProof }, "actor-a")
			expect(fixture.committed).toHaveLength(1)
			expect(fixture.committed[0]).toMatchObject({
				operation: "update",
				table: "ap_vouchers",
				values: paymentProof,
			})
			expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		})
	}

	it("pays an existing approved voucher with its proof metadata in the same transaction", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [baseInvoice],
			ap_vouchers: [baseVoucher],
		})
		const target = service(fixture)
		await target.payVoucher({ id: 9, amount: 100, ...paymentProof }, "actor-a")
		expect(
			fixture.committed.find(
				write => write.table === "ap_vouchers" && write.values.proofAttachmentKey
			)?.values
		).toMatchObject({ ...paymentProof, amount: "100.00" })
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
		expect(fixture.locks).toEqual(["purchase_invoice:update", "ap_vouchers:update"])
	})

	it("returns saved proof metadata and nullable fields for historical vouchers", async () => {
		for (const saved of [paymentProof, {}]) {
			const fixture = transactionFixture({
				purchase_invoice: [{ id: 7, invoiceNo: "SUP-007", supplierId: null }],
			})
			const target = service(fixture)
			target.db = fixture.tx
			const [result] = await target.hydrateVouchers([
				{
					...baseVoucher,
					...saved,
					voucherJournalEntryId: null,
					paymentJournalEntryId: null,
				},
			])
			expect(result).toMatchObject(
				Object.keys(saved).length
					? paymentProof
					: {
							proofAttachmentKey: null,
							proofAttachmentFileName: null,
							proofAttachmentMimeType: null,
							proofAttachmentSize: null,
						}
			)
			expect(fixture.pending).toEqual([])
		}
	})
})

describe("AP posting accounts and buyer VAT registration", () => {
	it("uses canonical setup accounts when legacy AP codes are absent", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 5, accountCode: "5000" },
				{ id: 2, accountCode: "2000" },
				{ id: 1, accountCode: "1010" },
			],
		})
		const target = service(fixture)
		const accounts = await AccountsPayableService.prototype["accountMap"].call(
			target,
			fixture.tx,
			"company-a",
			"cash"
		)
		expect(accounts.expense).toBe(5)
		expect(accounts.apControl).toBe(2)
		expect(accounts.cash).toBe(1)
		const accountFilter = fixture.conditions.find(
			item => item.table === "chart_of_accounts"
		)!.condition
		const query = new PgDialect().sqlToQuery(accountFilter as never)
		expect(query.params).toEqual(["company-a", true, true])
		expect(query.sql).toContain('"company_id"')
		expect(query.sql).toContain('"is_posting_account"')
		expect(() => accounts.inputTax).toThrow("1310")
	})
	it("retains configured legacy AP mappings when both canonical and legacy codes exist", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 50, accountCode: "5020" },
				{ id: 5, accountCode: "5000" },
				{ id: 21, accountCode: "2110" },
				{ id: 2, accountCode: "2000" },
			],
		})
		const accounts = await AccountsPayableService.prototype["accountMap"].call(
			service(fixture),
			fixture.tx,
			"company-a"
		)
		expect(accounts.expense).toBe(50)
		expect(accounts.apControl).toBe(21)
	})
	it("posts a NON-VAT buyer's complete supplier invoice to cost without an input-VAT account", async () => {
		const fixture = transactionFixture({
			companies: [{ businessTaxRegime: "non_vat" }],
			chart_of_accounts: [
				{ id: 5, accountCode: "5000" },
				{ id: 2, accountCode: "2000" },
			],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		target.buyerVatRegistration =
			AccountsPayableService.prototype["buyerVatRegistration"].bind(target)
		await target.createInvoice(sourceInput, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 5, debit: 1120, credit: 0, memo: "Inventory / expense" },
					{ primaryAccountId: 2, debit: 0, credit: 1120, memo: "AP control" },
				],
			})
		)
		expect(
			fixture.committed.find(
				write => write.table === "purchase_invoice" && write.operation === "insert"
			)?.values
		).toMatchObject({ grossAmount: "1000.00", taxAmount: "120.00", totalAmount: "1120.00" })
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({ grossAmount: "1120.00", vatRate: "0.120000", taxTreatment: "vatable" })
	})
	it("continues to split VAT buyer purchase cost and input VAT", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		await target.createInvoice(sourceInput, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 50, debit: 1000, credit: 0, memo: "Inventory / expense" },
					{ primaryAccountId: 13, debit: 120, credit: 0, memo: "Input tax" },
					{ primaryAccountId: 21, debit: 0, credit: 1120, memo: "AP control" },
				],
			})
		)
	})
	it.each(["unconfigured", undefined])(
		"blocks new postings when buyer registration is unknown (%s)",
		async businessTaxRegime => {
			const fixture = transactionFixture({
				companies: businessTaxRegime ? [{ businessTaxRegime }] : [],
			})
			const target = service(fixture)
			target.buyerVatRegistration =
				AccountsPayableService.prototype["buyerVatRegistration"].bind(target)
			await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow(
				"Business Tax Registration"
			)
			expect(fixture.committed).toEqual([])
			expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		}
	)
	it("settles the liability actually posted on the invoice when current mappings differ", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
		const target = service(fixture)
		target.accountMap.mockResolvedValue({ apControl: 999, cash: 10 })
		await target.createVoucher(
			{ supplierInvoiceId: 7, amount: 100, paymentMethod: "cash", payImmediately: true },
			"actor-a"
		)
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 21, debit: 100, credit: 0, memo: "AP control" },
					{ primaryAccountId: 10, debit: 0, credit: 100, memo: "Cash / bank" },
				],
			})
		)
	})
	it("reverses recorded VAT lines even after the buyer becomes NON-VAT and account mappings change", async () => {
		const fixture = transactionFixture({
			purchase_invoice: [baseInvoice],
			gl_journal_entry_lines: [
				{ accountCode: "5020", debit: "1000.00", credit: "0.00" },
				{ accountCode: "1310", debit: "120.00", credit: "0.00" },
				{ accountCode: "2110", debit: "0.00", credit: "1120.00" },
			],
		})
		const target = service(fixture)
		target.postedJournalLines = AccountsPayableService.prototype["postedJournalLines"].bind(target)
		target.accountMap.mockRejectedValue(new Error("Current chart must not reconstruct history"))
		target.buyerVatRegistration.mockResolvedValue("non_vat")
		await target.cancelInvoice({ id: 7 }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				reversesJournalEntryId: 301,
				lines: [
					{ accountCode: "5020", debit: 0, credit: 1000, memo: "Reverse AP invoice posting" },
					{ accountCode: "1310", debit: 0, credit: 120, memo: "Reverse AP invoice posting" },
					{ accountCode: "2110", debit: 1120, credit: 0, memo: "Reverse AP invoice posting" },
				],
			})
		)
		expect(target.accountMap).not.toHaveBeenCalled()
		expect(target.buyerVatRegistration).not.toHaveBeenCalled()
		const journalFilter = fixture.conditions.find(
			item => item.table === "gl_journal_entry_lines"
		)!.condition
		const query = new PgDialect().sqlToQuery(journalFilter as never)
		expect(query.params).toEqual([301, "company-a", "accounts-payable", "Posted", "Reversed"])
		expect(query.sql).toContain('"company_id"')
	})
	it("reverses a NON-VAT purchase including nonrecoverable VAT as one historical cost credit", async () => {
		const fixture = transactionFixture({ purchase_invoice: [baseInvoice] })
		const target = service(fixture)
		target.postedJournalLines.mockResolvedValue([
			{ accountId: 5, debit: 1120, credit: 0, memo: "Cost" },
			{ accountId: 2, debit: 0, credit: 1120, memo: "AP" },
		])
		await target.cancelInvoice({ id: 7 }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 5, debit: 0, credit: 1120, memo: "Reverse AP invoice posting" },
					{ primaryAccountId: 2, debit: 1120, credit: 0, memo: "Reverse AP invoice posting" },
				],
			})
		)
	})
})

it("reverses the original voucher accounts and amounts without using current settlement mappings", async () => {
	const fixture = transactionFixture({
		purchase_invoice: [{ ...baseInvoice, amountPaid: "100.00" }],
		ap_vouchers: [{ ...baseVoucher, status: "paid" }],
	})
	const target = service(fixture)
	target.accountMap.mockRejectedValue(new Error("Current settlement mappings are irrelevant"))
	await target.reverseVoucher({ id: 9 }, "actor-a")
	expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
		fixture.tx,
		expect.objectContaining({
			reversesJournalEntryId: 302,
			lines: [
				{ primaryAccountId: 21, debit: 0, credit: 100, memo: "Reverse voucher payment" },
				{ primaryAccountId: 10, debit: 100, credit: 0, memo: "Reverse voucher payment" },
			],
		})
	)
	expect(target.accountMap).not.toHaveBeenCalled()
})

it.each(
	[
		[],
		[
			{ accountCode: "5020", debit: "1000.00", credit: "0.00" },
			{ accountCode: "2110", debit: "0.00", credit: "1120.00" },
		],
	].map(original => ({ original }))
)("refuses to settle or reverse missing or unbalanced original journals", async ({ original }) => {
	const fixture = transactionFixture({
		purchase_invoice: [baseInvoice],
		gl_journal_entry_lines: original,
	})
	const target = service(fixture)
	target.postedJournalLines = AccountsPayableService.prototype["postedJournalLines"].bind(target)
	await expect(
		target.createVoucher({ supplierInvoiceId: 7, amount: 100, payImmediately: true }, "actor-a")
	).rejects.toThrow("missing or unbalanced")
	await expect(target.cancelInvoice({ id: 7 }, "actor-a")).rejects.toThrow("missing or unbalanced")
	expect(fixture.committed).toEqual([])
	expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
})
