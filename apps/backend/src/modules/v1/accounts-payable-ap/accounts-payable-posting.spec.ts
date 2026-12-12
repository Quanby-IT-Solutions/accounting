import { BadRequestException } from "@nestjs/common"
import { getTableName } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	ApLineSchema,
	CreateApSupplierInvoiceSchema,
	CreateApVoucherSchema,
	ListApPurchaseOrdersSchema,
} from "../../../../../../packages/contracts/src/modules/v1/accounts-payable-ap/accounts-payable-ap.schema"
import { AccountsPayableService } from "./accounts-payable-ap.service"

type Write = { operation: string; table: string; values: any }

function transactionFixture(rows: Record<string, any[]> = {}) {
	const pending: Write[] = []
	const committed: Write[] = []
	const locks: string[] = []
	const conditions: Array<{ table: string; condition: unknown }> = []
	const joins: Array<{ table: string; condition: unknown }> = []
	let sequence = 40
	const tx: any = {
		execute: jest.fn().mockResolvedValue([]),
		select: jest.fn(() => ({
			from(table: any) {
				const name = getTableName(table)
				const result = rows[name] ?? []
				const query: any = {
					innerJoin: (_table: unknown, condition: unknown) => {
						joins.push({ table: name, condition })
						return query
					},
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
	return { tx, db, pending, committed, locks, conditions, joins }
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
const baseOrder = {
	id: 12,
	companyId: "company-a",
	branchId: null,
	supplierId: 3,
	poNo: "PO-2026-000012",
	poDate: new Date("2026-10-21T00:00:00Z"),
	status: "draft",
	grossAmount: "1000.00",
	taxAmount: "120.00",
	totalAmount: "1120.00",
	amountPaid: "0.00",
	balanceDue: "1120.00",
	paymentStatus: "for_payment",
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
	target.getPurchaseOrderRow = jest.fn().mockResolvedValue({ ...baseOrder })
	target.getPurchaseOrder = jest.fn(async (id: number) => ({ id }))
	target.getVoucherRow = jest.fn().mockResolvedValue({ ...baseVoucher })
	target.getInvoice = jest.fn(async (id: number) => ({ id }))
	target.getVoucher = jest.fn(async (id: number) => ({ id }))
	target.writeAudit = jest.fn().mockResolvedValue(undefined)
	target.accountMap = jest.fn().mockResolvedValue({
		expense: 50,
		inputTax: 13,
		apControl: 21,
		cash: 10,
		supplierAdvance: 12,
		withholdingPayable: 22,
	})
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
	cashDisbursement: { paymentMethod: "cash" as const },
	supplierId: 3,
	invoiceNo: "SUP-NEW",
	invoiceDate: "2026-10-21",
	hasReceipt: true,
	lines: [{ description: "Paper", quantity: 2, unitCost: 500, taxAmount: 120 }],
}

describe("paid purchase invoices and independent purchase-order advances", () => {
	it("prepares a draft and posts only after the approver authorizes its amount and method", async () => {
		const preparation = transactionFixture({ purchase_invoice: [baseInvoice] })
		const preparer = service(preparation)
		await preparer.createVoucher(
			{
				supplierInvoiceId: 7,
				amount: 100,
				paymentMethod: "ada",
				paymentReference: "ADA-5",
				paymentBank: "Demo Bank • 1234",
			},
			"actor-a"
		)
		expect(preparation.committed[0]).toMatchObject({
			table: "ap_vouchers",
			values: { status: "draft", approvedById: null, approvedAt: null },
		})
		expect(preparer.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()

		const draft = {
			...baseVoucher,
			status: "draft",
			paymentMethod: "ada",
			paymentReference: "ADA-5",
			paymentBank: "Demo Bank • 1234",
		}
		const approval = transactionFixture({ purchase_invoice: [baseInvoice], ap_vouchers: [draft] })
		const approver = service(approval)
		await expect(approver.payVoucher({ id: draft.id }, "actor-a")).rejects.toThrow("Approve")
		await approver.approveVoucher(draft.id, "actor-a")
		expect(approval.committed[0]).toMatchObject({
			table: "ap_vouchers",
			values: { status: "approved", approvedById: "actor-a", approvedAt: expect.any(Date) },
		})
		expect(approver.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()

		const approved = { ...draft, status: "approved", approvedAt: new Date() }
		const release = transactionFixture({ purchase_invoice: [baseInvoice], ap_vouchers: [approved] })
		const payer = service(release)
		await expect(payer.payVoucher({ id: approved.id, amount: 101 }, "actor-a")).rejects.toThrow(
			"match the approved voucher"
		)
		await payer.payVoucher({ id: approved.id }, "actor-a")
		expect(payer.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
		expect(release.committed).toContainEqual(
			expect.objectContaining({
				operation: "update",
				table: "ap_vouchers",
				values: expect.objectContaining({ status: "paid", paymentJournalEntryId: 301 }),
			})
		)
	})

	it.each([null, 5])(
		"lists invoice-eligible orders in the authoritative exact workspace branch %s",
		async branchId => {
			const fixture = transactionFixture({ ap_purchase_orders: [baseOrder] })
			const target = service(fixture)
			target.db = fixture.tx
			target.resolveUserWorkspace.mockResolvedValue({ companyId: "company-a", branchId })
			target.hydratePos = jest.fn().mockResolvedValue([
				{ id: 12, hasLinkedInvoice: false, poNo: "PO-12", referenceNo: "Supplier-12" },
				{ id: 13, hasLinkedInvoice: true, poNo: "PO-13", referenceNo: null },
			])
			const input = ListApPurchaseOrdersSchema.parse({ forInvoice: true, supplierId: 3 })
			await expect(target.listPurchaseOrders(input, "actor-a")).resolves.toEqual([
				{ id: 12, hasLinkedInvoice: false, poNo: "PO-12", referenceNo: "Supplier-12" },
			])
			expect(target.resolveUserWorkspace).toHaveBeenCalledWith("actor-a")
			const query = new PgDialect().sqlToQuery(fixture.conditions[0]!.condition as never)
			expect(query.sql).toContain('"ap_purchase_orders"."company_id" =')
			expect(query.sql).toContain('"ap_purchase_orders"."branch_id" IS NOT DISTINCT FROM')
			expect(query.params).toEqual([
				"company-a",
				branchId,
				3,
				"draft",
				"approved",
				"0.00",
				"for_payment",
				"0.00",
			])
			expect(query.sql).toContain('"ap_purchase_orders"."amount_paid" =')
			expect(query.sql).toContain('"ap_purchase_orders"."balance_due" >')
			expect(fixture.pending).toEqual([])
		}
	)
	it.each([undefined, false])(
		"preserves company-wide HQ purchase-order listing when forInvoice is %s",
		async forInvoice => {
			const fixture = transactionFixture({ ap_purchase_orders: [baseOrder] })
			const target = service(fixture)
			target.db = fixture.tx
			const hydrated = [{ id: 12, hasLinkedInvoice: true }]
			target.hydratePos = jest.fn().mockResolvedValue(hydrated)
			await expect(target.listPurchaseOrders({ forInvoice }, "actor-a")).resolves.toEqual(hydrated)
			const query = new PgDialect().sqlToQuery(fixture.conditions[0]!.condition as never)
			expect(query.params).toEqual(["company-a"])
			expect(query.sql).not.toContain('"branch_id"')
			expect(query.sql).not.toContain('"amount_paid"')
			expect(query.sql).not.toContain('"balance_due"')
		}
	)
	it("returns the identical paid invoice linked to a PO before rejecting another PO invoice", async () => {
		const invoice = {
			...baseInvoice,
			invoiceNo: sourceInput.invoiceNo,
			purchaseOrderId: 12,
			historicalRecord: false,
			paymentStatus: "paid",
			amountPaid: "1120.00",
			balanceDue: "0.00",
			hasReceipt: true,
			notes: null,
			dueDate: null,
		}
		const fixture = transactionFixture({
			purchase_invoice: [invoice],
			purchase_invoice_line: sourceInput.lines,
			ap_vouchers: [{ ...baseVoucher, status: "paid", amount: "1120.00", paymentReference: null }],
		})
		const target = service(fixture)
		target.matchPurchaseOrder = jest
			.fn()
			.mockResolvedValue({ matchedPoLineIds: [1], discrepancyStatus: "none", notes: null })
		target.assertUninvoicedOrder = jest
			.fn()
			.mockRejectedValue(new Error("Should not reject saved invoice retry"))
		await expect(
			target.createInvoice({ ...sourceInput, purchaseOrderId: 12 }, "actor-a")
		).resolves.toEqual({ id: 7 })
		expect(target.assertUninvoicedOrder).not.toHaveBeenCalled()
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})
	it("marks orders with any same-company/branch noncancelled invoice as ineligible for another invoice", async () => {
		const fixture = transactionFixture({ purchase_invoice: [{ purchaseOrderId: 12 }] })
		const target = service(fixture)
		target.db = fixture.tx
		target.supplierMap = jest.fn().mockResolvedValue(new Map())
		const rows = await target.hydratePos([
			{ ...baseOrder, createdAt: new Date() },
			{ ...baseOrder, id: 13, createdAt: new Date() },
		])
		expect(rows.map((row: any) => [row.id, row.hasLinkedInvoice])).toEqual([
			[12, true],
			[13, false],
		])
		const filter = new PgDialect().sqlToQuery(fixture.conditions[0]!.condition as never)
		expect(filter.params).toEqual(expect.arrayContaining([12, 13, "cancelled"]))
		const join = new PgDialect().sqlToQuery(fixture.joins[0]!.condition as never)
		expect(join.sql).toContain(
			'"ap_purchase_orders"."company_id" = "purchase_invoice"."company_id"'
		)
		expect(join.sql).toContain(
			'"ap_purchase_orders"."branch_id" IS NOT DISTINCT FROM "purchase_invoice"."branch_id"'
		)
	})
	it("rejects a second linked invoice while holding the PO lock without another purchase or cash posting", async () => {
		const fixture = transactionFixture({ ap_purchase_orders: [baseOrder] })
		const target = service(fixture)
		target.matchPurchaseOrder = jest
			.fn()
			.mockResolvedValue({ matchedPoLineIds: [1], discrepancyStatus: "none", notes: null })
		target.assertUninvoicedOrder = jest
			.fn()
			.mockRejectedValue(
				new BadRequestException("This purchase order already has a supplier invoice.")
			)
		await expect(
			target.createInvoice({ ...sourceInput, purchaseOrderId: 12 }, "actor-a")
		).rejects.toThrow("already has a supplier invoice")
		expect(fixture.locks).toContain("ap_purchase_orders:update")
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})
	it("posts and pays a current invoice without an optional document and saves honest null attachment metadata", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		const input = CreateApSupplierInvoiceSchema.parse({ ...sourceInput, hasReceipt: undefined })
		await target.createInvoice(input, "actor-a")
		const invoice = fixture.committed.find(
			write => write.table === "purchase_invoice" && write.operation === "insert"
		)?.values
		expect(invoice).toMatchObject({
			hasReceipt: true,
			discrepancyStatus: "none",
			attachmentKey: null,
			attachmentUrl: null,
			attachmentFileName: null,
			attachmentMimeType: null,
			attachmentSize: null,
		})
		expect(target.storage.getFile).not.toHaveBeenCalled()
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(2)
		expect(
			fixture.committed.some(
				write =>
					write.table === "purchase_invoice" &&
					write.values.paymentStatus === "paid" &&
					write.values.balanceDue === "0.00"
			)
		).toBe(true)
	})
	it("keeps an explicit unconfirmed goods receipt separate from optional supplier-document presence", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		await target.createInvoice({ ...sourceInput, hasReceipt: false }, "actor-a")
		expect(
			fixture.committed.find(
				write => write.table === "purchase_invoice" && write.operation === "insert"
			)?.values
		).toMatchObject({
			hasReceipt: false,
			discrepancyStatus: "missing_receipt",
			attachmentKey: null,
		})
	})
	it.each([
		{ accountCode: "1010", accountName: "Supplier Advances" },
		{ accountCode: "1020", accountName: "Supplier Advances" },
		{ accountCode: "1310", accountName: "Supplier Advances" },
		{ accountCode: "1170", accountName: "Supplier Advances" },
		{ accountCode: "CUSTOM", accountName: "Cash in Bank" },
		{ accountCode: "CUSTOM", accountName: "Input-VAT" },
		{ accountCode: "CUSTOM", accountName: "InputVAT" },
		{ accountCode: "CUSTOM", accountName: "Trade Receivables" },
		{ accountCode: "CUSTOM", accountName: "Inventory" },
	])("blocks misleading supplier advance account mappings before posting: %j", async account => {
		const fixture = transactionFixture({
			ap_purchase_orders: [baseOrder],
			chart_of_accounts: [{ id: 12, accountType: "asset", normalBalance: "debit", ...account }],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		await expect(
			target.createVoucher(
				{
					purchaseOrderId: 12,
					payImmediately: true,
					paymentMethod: "cash",
					supplierAdvanceAccountId: 12,
				},
				"actor-a"
			)
		).rejects.toThrow("excluding cash, bank, input VAT")
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(fixture.committed).toEqual([])
	})
	it("requires current invoice settlement details and forbids injecting payments into historical capture", () => {
		expect(
			CreateApSupplierInvoiceSchema.safeParse({ ...sourceInput, cashDisbursement: undefined })
				.success
		).toBe(false)
		expect(
			CreateApSupplierInvoiceSchema.safeParse({ ...sourceInput, historicalRecord: true }).success
		).toBe(false)
		expect(
			CreateApSupplierInvoiceSchema.safeParse({
				...sourceInput,
				historicalRecord: true,
				cashDisbursement: undefined,
			}).success
		).toBe(true)
		for (const source of [{}, { supplierInvoiceId: 7, purchaseOrderId: 12 }])
			expect(CreateApVoucherSchema.safeParse(source).success).toBe(false)
		expect(
			CreateApVoucherSchema.safeParse({
				purchaseOrderId: 12,
				supplierAdvanceAccountId: 12,
				payImmediately: true,
			}).success
		).toBe(true)
	})
	it("commits the current invoice, two canonical journals, paid voucher and both source books together", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		await target.createInvoice(sourceInput, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(2)
		expect(
			fixture.committed.find(write => write.table === "ap_vouchers" && write.operation === "insert")
				?.values
		).toMatchObject({
			supplierInvoiceId: 41,
			purchaseOrderId: null,
			amount: "1120.00",
			paymentMethod: "cash",
		})
		expect(
			fixture.committed.some(
				write => write.table === "ap_vouchers" && write.values.status === "paid"
			)
		).toBe(true)
		expect(
			fixture.committed.some(
				write =>
					write.table === "purchase_invoice" &&
					write.values.paymentStatus === "paid" &&
					write.values.balanceDue === "0.00"
			)
		).toBe(true)
		expect(
			fixture.committed
				.filter(write => write.table === "looseleaf_source_documents")
				.map(write => write.values.journalKind)
		).toEqual(["purchases_book", "cash_disbursements"])
	})
	it("rolls back the entire invoice when its automatic cash journal fails", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		target.canonicalPosting.postWithinTransaction
			.mockResolvedValueOnce({ journalEntryId: 301 })
			.mockRejectedValueOnce(new Error("Payment period is closed"))
		await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow(
			"Payment period is closed"
		)
		expect(fixture.committed).toEqual([])
		expect(fixture.pending).toEqual([])
	})
	it.each([
		{},
		{ lines: [{ ...sourceInput.lines[0], description: "Different source" }] },
		{ cashDisbursement: { paymentMethod: "bank_transfer" } },
	])(
		"retries the identical paid invoice without cash duplication and rejects changed details: %j",
		async changes => {
			const invoice = {
				...baseInvoice,
				invoiceNo: sourceInput.invoiceNo,
				historicalRecord: false,
				paymentStatus: "paid",
				amountPaid: "1120.00",
				balanceDue: "0.00",
				purchaseOrderId: null,
				hasReceipt: true,
				notes: null,
				dueDate: null,
			}
			const fixture = transactionFixture({
				purchase_invoice: [invoice],
				purchase_invoice_line: sourceInput.lines,
				ap_vouchers: [
					{ ...baseVoucher, status: "paid", amount: "1120.00", paymentReference: null },
				],
			})
			const target = service(fixture)
			const result = target.createInvoice({ ...sourceInput, ...changes }, "actor-a")
			if (Object.keys(changes).length)
				await expect(result).rejects.toThrow("different source or payment")
			else await expect(result).resolves.toEqual({ id: 7 })
			expect(fixture.committed).toEqual([])
			expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		}
	)
	it("creates an unpaid order with ATCs and no invoice, voucher or accounting journal", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		await target.createPurchaseOrder(
			{
				supplierId: 3,
				poDate: "2026-10-21",
				referenceNo: "SUP-ORDER",
				lines: [{ ...sourceInput.lines[0], atc: "wi010" }],
			},
			"actor-a"
		)
		expect(fixture.committed.map(write => write.table)).toEqual([
			"ap_purchase_orders",
			"ap_purchase_orders",
			"ap_purchase_order_lines",
			"gam_page_collections",
		])
		expect(fixture.committed[0]?.values).toMatchObject({
			amountPaid: "0.00",
			balanceDue: "1070.00",
			paymentStatus: "for_payment",
			status: "draft",
			referenceNo: "SUP-ORDER",
		})
		expect(fixture.committed[2]?.values).toMatchObject({ atc: "WI010" })
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})
	it.each([
		['["WI010","WC010"]', "wi010", "WI010"],
		["WC010", "WC010", "WC010"],
	] as const)("accepts an ATC registered to the supplier (%s)", async (registered, atc, stored) => {
		const fixture = transactionFixture()
		const target = service(fixture)
		target.getSupplier.mockResolvedValue({ id: 3, name: "Supplier", atc: registered })
		await target.createPurchaseOrder(
			{ supplierId: 3, poDate: "2026-10-21", lines: [{ ...sourceInput.lines[0], atc }] },
			"actor-a"
		)
		expect(fixture.committed[2]?.values).toMatchObject({ atc: stored })
	})

	it("rejects a line ATC that is not registered to the supplier before writing anything", async () => {
		const fixture = transactionFixture()
		const target = service(fixture)
		target.getSupplier.mockResolvedValue({ id: 3, name: "Supplier", atc: '["WI010"]' })
		await expect(
			target.createPurchaseOrder(
				{ supplierId: 3, poDate: "2026-10-21", lines: [{ ...sourceInput.lines[0], atc: "WC050" }] },
				"actor-a"
			)
		).rejects.toThrow("ATC WC050 is not registered to Supplier")
		expect(fixture.committed).toEqual([])
		expect(fixture.pending).toEqual([])
		expect(target.writeAudit).not.toHaveBeenCalled()
	})
	it.each([500, 1120])(
		"records a manual %s order payment as an advance without claiming invoice or VAT",
		async amount => {
			const fixture = transactionFixture({ ap_purchase_orders: [baseOrder] })
			const target = service(fixture)
			await target.createVoucher(
				{
					purchaseOrderId: 12,
					amount,
					payImmediately: true,
					paymentMethod: "cash",
					supplierAdvanceAccountId: 12,
				},
				"actor-a"
			)
			expect(fixture.locks[0]).toBe("ap_purchase_orders:update")
			expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
				fixture.tx,
				expect.objectContaining({
					lines: [
						{
							primaryAccountId: 12,
							debit: amount,
							credit: 0,
							memo: "Supplier advance (no input VAT claimed)",
						},
						{ primaryAccountId: 10, debit: 0, credit: amount, memo: "Cash / bank" },
					],
				})
			)
			expect(
				fixture.committed.find(
					write => write.table === "ap_vouchers" && write.operation === "insert"
				)?.values
			).toMatchObject({
				supplierInvoiceId: null,
				purchaseOrderId: 12,
				supplierAdvanceAccountId: 12,
			})
			expect(
				fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
			).toMatchObject({ journalKind: "cash_disbursements", invoiceNo: null, vatRate: "0.000000" })
			expect(fixture.committed.some(write => write.table === "purchase_invoice")).toBe(false)
			expect(
				fixture.committed.find(write => write.table === "ap_purchase_orders")?.values
			).toMatchObject({
				amountPaid: amount.toFixed(2),
				balanceDue: (1120 - amount).toFixed(2),
				paymentStatus: amount === 1120 ? "paid" : "for_payment",
			})
		}
	)
	it("returns an already paid order voucher for an identical reference without a second advance", async () => {
		const paid = {
			...baseVoucher,
			supplierInvoiceId: null,
			purchaseOrderId: 12,
			supplierAdvanceAccountId: 12,
			status: "paid",
			amount: "1120.00",
			paidAt: new Date("2026-10-22T00:00:00Z"),
		}
		const fixture = transactionFixture({
			ap_purchase_orders: [
				{ ...baseOrder, amountPaid: "1120.00", balanceDue: "0.00", paymentStatus: "paid" },
			],
			ap_vouchers: [paid],
		})
		const target = service(fixture)
		await target.createVoucher(
			{
				purchaseOrderId: 12,
				amount: 1120,
				paymentMethod: "cash",
				paymentReference: "request-001",
				supplierAdvanceAccountId: 12,
				payImmediately: true,
			},
			"actor-a"
		)
		expect(fixture.committed).toEqual([])
		expect(target.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})
	it("pays a previously prepared order voucher through the same supplier-advance posting path", async () => {
		const voucher = {
			...baseVoucher,
			supplierInvoiceId: null,
			purchaseOrderId: 12,
			supplierAdvanceAccountId: 12,
		}
		const fixture = transactionFixture({ ap_purchase_orders: [baseOrder], ap_vouchers: [voucher] })
		const target = service(fixture)
		target.getVoucherRow.mockResolvedValue(voucher)
		await target.payVoucher({ id: 9 }, "actor-a")
		expect(fixture.locks.slice(0, 2)).toEqual(["ap_purchase_orders:update", "ap_vouchers:update"])
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{
						primaryAccountId: 12,
						debit: 100,
						credit: 0,
						memo: "Supplier advance (no input VAT claimed)",
					},
					{ primaryAccountId: 10, debit: 0, credit: 100, memo: "Cash / bank" },
				],
			})
		)
	})
	it("reverses an actual order advance using its saved journal and restores the unpaid order balance", async () => {
		const voucher = {
			...baseVoucher,
			supplierInvoiceId: null,
			purchaseOrderId: 12,
			supplierAdvanceAccountId: 12,
			status: "paid",
			amount: "500.00",
		}
		const fixture = transactionFixture({
			ap_purchase_orders: [{ ...baseOrder, amountPaid: "500.00", balanceDue: "620.00" }],
			ap_vouchers: [voucher],
		})
		const target = service(fixture)
		target.getVoucherRow.mockResolvedValue(voucher)
		target.postedJournalLines.mockResolvedValue([
			{ accountId: 12, debit: 500, credit: 0 },
			{ accountId: 10, debit: 0, credit: 500 },
		])
		await target.reverseVoucher({ id: 9, reason: "Returned deposit" }, "actor-a")
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				reversesJournalEntryId: 302,
				lines: [
					{ primaryAccountId: 12, debit: 0, credit: 500, memo: "Reverse voucher payment" },
					{ primaryAccountId: 10, debit: 500, credit: 0, memo: "Reverse voucher payment" },
				],
			})
		)
		expect(
			fixture.committed.find(write => write.table === "ap_purchase_orders")?.values
		).toMatchObject({ amountPaid: "0.00", balanceDue: "1120.00", paymentStatus: "for_payment" })
		expect(
			fixture.committed.find(write => write.table === "looseleaf_source_documents")?.values
		).toMatchObject({ invoiceNo: null, grossAmount: "-500.00", vatRate: "0.000000" })
	})
	it.each(["closed", "cancelled"])(
		"rejects a %s order before posting its advance",
		async status => {
			const fixture = transactionFixture({ ap_purchase_orders: [{ ...baseOrder, status }] })
			const target = service(fixture)
			await expect(
				target.createVoucher({ purchaseOrderId: 12, payImmediately: true }, "actor-a")
			).rejects.toThrow("Only open purchase orders")
			expect(fixture.committed).toEqual([])
		}
	)
	it("does not pay a purchase order after its supplier invoice exists", async () => {
		const fixture = transactionFixture({
			ap_purchase_orders: [baseOrder],
			purchase_invoice: [baseInvoice],
		})
		const target = service(fixture)
		await expect(
			target.createVoucher({ purchaseOrderId: 12, payImmediately: true }, "actor-a")
		).rejects.toThrow("already has a supplier invoice")
		expect(fixture.committed).toEqual([])
	})
	it("rejects foreign orders and overpayment before committing financial records", async () => {
		for (const foreign of [false, true]) {
			const fixture = transactionFixture({ ap_purchase_orders: [baseOrder] })
			const target = service(fixture)
			if (foreign)
				target.getPurchaseOrderRow.mockResolvedValue({ ...baseOrder, companyId: "company-b" })
			await expect(
				target.createVoucher({ purchaseOrderId: 12, amount: 1121, payImmediately: true }, "actor-a")
			).rejects.toThrow(foreign ? "this company" : "exceeds")
			expect(fixture.committed).toEqual([])
		}
	})
	it.each([
		{ accountType: "expense", normalBalance: "debit" },
		{ accountType: "asset", normalBalance: "credit" },
	])("rejects an unsuitable selected supplier-advance account: %j", async classification => {
		const fixture = transactionFixture({
			chart_of_accounts: [{ id: 12, accountCode: "1300", ...classification }],
		})
		const target = service(fixture)
		const accounts = await AccountsPayableService.prototype["accountMap"].call(
			target,
			fixture.tx,
			"company-a",
			"cash",
			12
		)
		expect(() => accounts.supplierAdvance).toThrow("active posting debit asset")
		const query = new PgDialect().sqlToQuery(fixture.conditions[0]!.condition as never)
		expect(query.params).toEqual(["company-a", true, true])
	})
})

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
		await expect(target.createInvoice(sourceInput, "actor-a")).rejects.toThrow("already exists")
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
		expect(target.accountMap).toHaveBeenCalledWith(fixture.tx, "company-a", "cash", undefined, {
			withholdingPayableAccountId: undefined,
		})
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
	it("uses account 1310 when the company has not chosen another Input VAT account", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 13, accountCode: "1310", accountName: "Input VAT", accountType: "asset" },
				{ id: 5, accountCode: "5000" },
				{ id: 2, accountCode: "2000" },
			],
		})
		const accounts = await AccountsPayableService.prototype["accountMap"].call(
			service(fixture),
			fixture.tx,
			"company-a"
		)
		expect(accounts.inputTax).toBe(13)
	})
	it("posts the entered VAT to a selected company account when 1310 is absent", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 5, accountCode: "5000", accountName: "Purchases", accountType: "expense" },
				{ id: 2, accountCode: "2000", accountName: "Accounts payable", accountType: "liability" },
				{ id: 10, accountCode: "1010", accountName: "Cash", accountType: "asset" },
				{ id: 77, accountCode: "1355", accountName: "VAT input", accountType: "asset" },
			],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		target.postedJournalLines = jest.fn().mockResolvedValue([
			{ accountId: 5, debit: 100, credit: 0, memo: "Inventory / expense" },
			{ accountId: 77, debit: 10.71, credit: 0, memo: "Input tax" },
			{ accountId: 2, debit: 0, credit: 100, memo: "AP control" },
		])
		await target.createInvoice(
			{
				...sourceInput,
				inputVatAccountId: 77,
				saveInputVatAccount: true,
				lines: [{ description: "Paper", quantity: 1, unitCost: 89.29, taxAmount: 10.71 }],
			},
			"actor-a"
		)
		expect(target.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			fixture.tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 5, debit: 89.29, credit: 0, memo: "Inventory / expense" },
					{ primaryAccountId: 77, debit: 10.71, credit: 0, memo: "Input tax" },
					{ primaryAccountId: 2, debit: 0, credit: 100, memo: "AP control" },
				],
			})
		)
		expect(
			fixture.committed.find(
				write => write.table === "purchase_invoice" && write.operation === "insert"
			)?.values
		).toMatchObject({ grossAmount: "89.29", taxAmount: "10.71", totalAmount: "100.00" })
		expect(
			fixture.committed.find(write => write.table === "gam_page_collections")?.values.payload
		).toMatchObject({ inputVatAccountId: 77 })
	})
	it("rejects an Input VAT account that is not an active posting account of this company", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 5, accountCode: "5000" },
				{ id: 2, accountCode: "2000" },
				{ id: 10, accountCode: "1010" },
			],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		await expect(
			target.createInvoice({ ...sourceInput, inputVatAccountId: 999 }, "actor-a")
		).rejects.toThrow("active posting account in this company")
		expect(fixture.committed).toEqual([])
		const accountFilter = fixture.conditions.find(
			item => item.table === "chart_of_accounts"
		)!.condition
		expect(new PgDialect().sqlToQuery(accountFilter as never).params).toContain("company-a")
	})
	it("reduces the amount due by withholding and posts it when the invoice is paid", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 5, accountCode: "5000", accountName: "Expense", accountType: "expense" },
				{ id: 2, accountCode: "2000", accountName: "Accounts payable", accountType: "liability" },
				{ id: 10, accountCode: "1010", accountName: "Cash", accountType: "asset" },
				{ id: 13, accountCode: "1310", accountName: "Input VAT", accountType: "asset" },
				{
					id: 22,
					accountCode: "2220",
					accountName: "Withholding Tax Payable",
					accountType: "liability",
				},
			],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		target.postedJournalLines = jest.fn().mockResolvedValue([
			{ accountId: 5, debit: 1000, credit: 0, memo: "Inventory / expense" },
			{ accountId: 13, debit: 120, credit: 0, memo: "Input tax" },
			{ accountId: 2, debit: 0, credit: 1120, memo: "AP control" },
		])
		await target.createInvoice(
			{
				...sourceInput,
				lines: [
					{
						description: "Paper",
						quantity: 1,
						unitCost: 1000,
						taxAmount: 120,
						withholdingAmount: 100,
					},
				],
			},
			"actor-a"
		)
		expect(
			fixture.committed.find(
				write => write.table === "purchase_invoice" && write.operation === "insert"
			)?.values
		).toMatchObject({ totalAmount: "1120.00", balanceDue: "1020.00" })
		expect(
			fixture.committed.filter(write => write.table === "gam_page_collections").at(-1)?.values
				.payload
		).toMatchObject({ total: "100.00", recognized: "100.00" })
		const payment = target.canonicalPosting.postWithinTransaction.mock.calls.at(-1)[1]
		expect(payment.entryDate).toBeInstanceOf(Date)
		expect(payment.lines).toEqual([
			expect.objectContaining({ primaryAccountId: 2, debit: 1120, credit: 0, memo: "AP control" }),
			expect.objectContaining({
				primaryAccountId: 10,
				debit: 0,
				credit: 1020,
				memo: "Cash / bank",
			}),
			expect.objectContaining({
				primaryAccountId: 22,
				debit: 0,
				credit: 100,
				memo: "Expanded withholding tax",
			}),
		])
		expect(AccountsPayableService.prototype["withholdingShare"].call(target, 510, 1020, 100)).toBe(
			50
		)
	})
	it("rejects a withholding payable account that is not active for this company", async () => {
		const fixture = transactionFixture({
			chart_of_accounts: [
				{ id: 5, accountCode: "5000" },
				{ id: 2, accountCode: "2000" },
				{ id: 10, accountCode: "1010" },
				{ id: 13, accountCode: "1310" },
			],
		})
		const target = service(fixture)
		target.accountMap = AccountsPayableService.prototype["accountMap"].bind(target)
		await expect(
			target.createInvoice(
				{
					...sourceInput,
					withholdingPayableAccountId: 999,
					lines: [{ description: "Paper", quantity: 1, unitCost: 100, withholdingAmount: 10 }],
				},
				"actor-a"
			)
		).rejects.toThrow(/withholding tax payable/)
		expect(fixture.committed).toEqual([])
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
				{ id: 10, accountCode: "1010" },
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
