import { ConfigService } from "@nestjs/config"
import { randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { and, eq } from "drizzle-orm"

import {
	calculateVatReturn,
	mergeVatPurchaseReviews,
	type VatPurchaseReview,
} from "@repo/contracts/bir-2550q"
import { createDBClient, type PooledDBClient } from "@repo/db/client"
import {
	apSupplierInvoices,
	apVouchers,
	chartOfAccounts,
	companies,
	customers,
	documentSeries,
	financeChartAccounts,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	productsServices,
	salesPayments,
	setupChecklist,
	suppliers,
	taxConfigurations,
	transactionDocuments,
	users,
} from "@repo/db/schema"

import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { S3Service } from "@/modules/s3/s3.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { AccountsPayableService } from "@/modules/v1/accounts-payable-ap/accounts-payable-ap.service"
import { BirComplianceService } from "@/modules/v1/bir-compliance/bir-compliance.service"
import { GeneralLedgerService } from "@/modules/v1/general-ledger/general-ledger.service"
import { LooseleafBooksService } from "@/modules/v1/looseleaf-books/looseleaf-books.service"
import { PaymentsService } from "@/modules/v1/payments/payments.service"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

// Load the real pure projections without the unrelated ESM ORPC contract barrel.
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("../../../packages/contracts/src/app-roles"),
	...jest.requireActual(
		"../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection"
	),
}))

// This suite never falls back to .env or the application's configured database.
// Run only against the disposable local PostgreSQL database created for this check.
const testUrl = process.env.SOURCE_FLOW_TEST_DATABASE_URL
const isolatedDescribe = testUrl ? describe : describe.skip

function assertDisposableDatabase(value: string) {
	const target = new URL(value)
	if (
		!["postgres:", "postgresql:"].includes(target.protocol) ||
		!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
		target.port !== "55443" ||
		!target.pathname.startsWith("/qaccounting_journal_flow")
	) {
		throw new Error(
			"Source-flow integration tests require the disposable local qaccounting_journal_flow database on port55443."
		)
	}
}

type Workspace = {
	companyId: string
	actorId: string
	customerId: number
	supplierId: number
	productId: number
	exemptProductId: number
	zeroProductId: number
	vatId: number
	exemptId: number
	zeroId: number
}
const accountDefinitions = [
	["1010", "Cash", "asset", "debit"],
	["1020", "Bank", "asset", "debit"],
	["1050", "Supplier Advances", "asset", "debit"],
	["1100", "Accounts receivable", "asset", "debit"],
	["1310", "Input VAT", "asset", "debit"],
	["2110", "Accounts payable", "liability", "credit"],
	["2200", "Output VAT", "liability", "credit"],
	["4000", "Sales", "income", "credit"],
	["4010", "Service revenue", "income", "credit"],
	["5020", "Purchases", "expense", "debit"],
] as const

isolatedDescribe("source documents and payments → journals (disposable PostgreSQL)", () => {
	let db: PooledDBClient
	let sales: SalesInvoiceOfficialReceiptService
	let payments: PaymentsService
	let ap: AccountsPayableService
	let books: LooseleafBooksService
	let ledger: GeneralLedgerService
	let workspace: Workspace
	let priorDatabaseUrl: string | undefined

	jest.setTimeout(60_000)

	beforeAll(async () => {
		assertDisposableDatabase(testUrl!)
		priorDatabaseUrl = process.env.DATABASE_URL
		process.env.DATABASE_URL = testUrl!
		db = createDBClient(testUrl!)
		// This explicit additive schema install runs only after the disposable-database guard.
		await db.$client.query(
			readFileSync(
				resolve(
					__dirname,
					"../../../packages/db/src/migrations/20261103130000_transaction_document_archive.sql"
				),
				"utf8"
			)
		)
		const storage = new S3Service(new ConfigService())
		const archive = new DocumentArchiveService(storage)
		// Do not call onModuleInit: this suite validates enqueue/financial atomicity without provider I/O.
		const canonical = new CanonicalPostingService()
		payments = new PaymentsService(canonical, archive)
		sales = new SalesInvoiceOfficialReceiptService(canonical, payments, archive)
		ap = new AccountsPayableService(canonical, storage)
		books = new LooseleafBooksService()
		ledger = new GeneralLedgerService()
		await db
			.insert(glCurrencies)
			.values({ currencyCode: "PHP", name: "Philippine Peso", isBase: true })
			.onConflictDoNothing()
		await db
			.insert(financeChartAccounts)
			.values(
				accountDefinitions.map(([accountCode, title, classification, normalBalance]) => ({
					accountCode,
					title,
					classification,
					normalBalance,
					isActive: true,
				}))
			)
			.onConflictDoNothing()
	})

	afterAll(async () => {
		if (db) await db.$client.end()
		if (priorDatabaseUrl === undefined) delete process.env.DATABASE_URL
		else process.env.DATABASE_URL = priorDatabaseUrl
	})

	async function seedWorkspace(): Promise<Workspace> {
		const suffix = randomUUID()
		const companyId = `source-flow-${suffix}`
		const actorId = `source-flow-user-${suffix}`
		await db.insert(companies).values({
			id: companyId,
			legalName: `Journal Flow Test ${suffix}`,
			tradeName: "Journal Flow Test",
			tin: `TEST-${suffix}`,
			rdoCode: "000",
			birCertificateOfRegistrationNo: "TEST-ONLY",
			businessAddress: "Synthetic test address",
			zipCode: "1000",
			businessTaxRegime: "vat",
			registeredEmail: `${suffix}@example.invalid`,
			registeredPhone: "0000000000",
			status: "active",
			issuingScope: "goods_and_services",
			invoiceStrategy: "separate_goods_services",
		})
		await db.insert(users).values({
			id: actorId,
			companyId,
			email: `${actorId}@example.invalid`,
			name: "Journal Flow Test User",
		})
		await db.insert(setupChecklist).values({
			companyId,
			status: "complete",
			companyProfileCompleted: true,
			chartOfAccountsCompleted: true,
			taxConfigurationCompleted: true,
			documentSeriesCompleted: true,
			openingTrialBalanceCompleted: true,
			branchSetupCompleted: true,
			posTerminalsCompleted: true,
			productsServicesCompleted: true,
			customersCompleted: true,
			usersRolesCompleted: true,
		})
		const accountRows = await db
			.insert(chartOfAccounts)
			.values(
				accountDefinitions.map(([accountCode, accountName, accountType, normalBalance]) => ({
					companyId,
					accountCode,
					accountName,
					accountType,
					normalBalance,
					isActive: true,
				}))
			)
			.returning()
		const account = (code: string) => accountRows.find(row => row.accountCode === code)!.id
		const taxes = await db
			.insert(taxConfigurations)
			.values([
				{
					companyId,
					code: "VAT",
					name: "VAT",
					taxType: "vatable",
					rate: "0.12",
					outputVatAccountId: account("2200"),
				},
				{
					companyId,
					code: "EXEMPT",
					name: "Exempt",
					taxType: "vat_exempt",
					rate: "0",
					outputVatAccountId: account("2200"),
				},
				{
					companyId,
					code: "ZERO",
					name: "Zero rated",
					taxType: "zero_rated",
					rate: "0",
					outputVatAccountId: account("2200"),
				},
			])
			.returning()
		const tax = (code: string) => taxes.find(row => row.code === code)!.id
		const products = await db
			.insert(productsServices)
			.values([
				{
					companyId,
					sku: "VAT-SERVICE",
					barcode: `vat-${suffix}`,
					name: "VAT Service",
					description: "Synthetic VAT service",
					type: "service",
					unitPrice: "1120",
					taxConfigId: tax("VAT"),
					salesAccountId: account("4010"),
				},
				{
					companyId,
					sku: "EXEMPT-SERVICE",
					barcode: `exempt-${suffix}`,
					name: "Exempt Service",
					description: "Synthetic exempt service",
					type: "service",
					unitPrice: "500",
					taxConfigId: tax("EXEMPT"),
					salesAccountId: account("4010"),
				},
				{
					companyId,
					sku: "ZERO-SERVICE",
					barcode: `zero-${suffix}`,
					name: "Zero Service",
					description: "Synthetic zero-rated service",
					type: "service",
					unitPrice: "300",
					taxConfigId: tax("ZERO"),
					salesAccountId: account("4010"),
				},
			])
			.returning()
		const [customer] = await db
			.insert(customers)
			.values({
				companyId,
				customerNo: "TEST-CUSTOMER",
				name: "Synthetic Customer",
				tin: "000-000-000-000",
				email: "buyer@example.invalid",
				phone: "000",
				address: "Synthetic buyer address",
				arStatus: "good_standing",
				creditLimit: "100000",
			})
			.returning()
		const [supplier] = await db
			.insert(suppliers)
			.values({
				companyId,
				supplierNo: `TEST-${suffix}`,
				name: "Synthetic Supplier",
				tin: "000-000-000-000",
				address: "Synthetic supplier address",
			})
			.returning()
		await db.insert(documentSeries).values({
			companyId,
			documentType: "service_invoice",
			prefix: "",
			startNo: 1,
			nextNo: 1,
			endNo: 9999999,
			isVat: true,
			isPrimary: true,
			isActive: true,
			status: "active",
		})
		return {
			companyId,
			actorId,
			customerId: customer!.id,
			supplierId: supplier!.id,
			productId: products[0]!.id,
			exemptProductId: products[1]!.id,
			zeroProductId: products[2]!.id,
			vatId: tax("VAT"),
			exemptId: tax("EXEMPT"),
			zeroId: tax("ZERO"),
		}
	}

	beforeEach(async () => {
		workspace = await seedWorkspace()
	})

	function invoiceInput(salesType: "cash" | "credit", amount = "1120.00") {
		return {
			companyId: workspace.companyId,
			customerId: workspace.customerId,
			transactionDate: "2026-10-21",
			documentType: "service_invoice" as const,
			salesType,
			scPwdDiscount: "0.00",
			withholdingTax: "0.00",
			additionalVat: "0.00",
			lineItems: [
				{
					productServiceId: workspace.productId,
					description: "Synthetic invoice service",
					quantity: "1",
					unitPrice: amount,
					discountAmount: "0.00",
					taxConfigId: workspace.vatId,
					vatInclusive: true,
				},
			],
		}
	}
	async function companyEntries() {
		return db
			.select()
			.from(glJournalEntries)
			.where(eq(glJournalEntries.companyId, workspace.companyId))
	}
	async function assertBalancedEntries() {
		const entries = await companyEntries()
		for (const entry of entries) {
			const lines = await db
				.select()
				.from(glJournalEntryLines)
				.where(eq(glJournalEntryLines.entryId, entry.id))
			expect(lines.length).toBeGreaterThanOrEqual(2)
			expect(
				lines.reduce((sum, line) => sum + Number(line.debitAmount) - Number(line.creditAmount), 0)
			).toBeCloseTo(0, 2)
		}
		return entries
	}
	async function bookRows(
		journalKind: "sales_book" | "cash_receipts" | "purchases_book" | "cash_disbursements"
	) {
		return (await books.list({ journalKind }, workspace.actorId)).records
	}

	it("cash invoice creates one sale, one collection, balanced journals and immediate book/ledger links", async () => {
		const invoice = await sales.create(invoiceInput("cash"), {}, workspace.actorId)
		expect(invoice.postingError).toBeUndefined()
		expect(invoice.status).toBe("paid")
		const archiveRows = await db
			.select()
			.from(transactionDocuments)
			.where(eq(transactionDocuments.invoiceId, invoice.id))
		const issued = archiveRows.find(row => row.event === "invoice_posted")!
		const receipt = archiveRows.find(row => row.kind === "payment-receipt")!
		expect(issued).toBeDefined()
		expect(receipt).toBeDefined()
		expect(issued.id).not.toBe(receipt.id)
		expect(issued.storageKey).not.toBe(receipt.storageKey)
		expect(issued.snapshot).toMatchObject({ receipt: { paymentRecorded: false, amountPaid: 0 } })
		expect(receipt.snapshot).toMatchObject({ payment: { amount: "1120.00", balanceAfter: "0.00" } })
		expect(invoice.bookRecordIds).toHaveLength(1)
		expect(await bookRows("sales_book")).toHaveLength(1)
		expect(await bookRows("cash_receipts")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(2)
		await sales.post(invoice.id, workspace.actorId)
		expect(await companyEntries()).toHaveLength(2)
		expect(await bookRows("cash_receipts")).toHaveLength(1)
		const journals = await ledger.listJournalEntries({}, workspace.actorId)
		expect(journals).toHaveLength(2)
		const receivables = await ledger.getAccountLedger({ accountCode: "1100" }, workspace.actorId)
		expect(Number(receivables.endingBalance)).toBeCloseTo(0, 2)
	})

	it("credit draft stays unposted; partial/full receipts and one refund preserve journal trace", async () => {
		const draft = await sales.create(invoiceInput("credit"), {}, workspace.actorId)
		expect(draft.status).toBe("draft")
		expect(await companyEntries()).toHaveLength(0)
		expect(await bookRows("sales_book")).toHaveLength(0)
		await sales.post(draft.id, workspace.actorId)
		const first = await payments.create(
			{
				salesInvoiceId: draft.id,
				tenderType: "cash",
				amountTendered: "280",
				amountApplied: "280",
				referenceNo: "partial-one",
			},
			workspace.actorId
		)
		await payments.create(
			{
				salesInvoiceId: draft.id,
				tenderType: "bank_transfer",
				amountTendered: "840",
				amountApplied: "840",
				referenceNo: "final-two",
				bankName: "Synthetic Bank",
			},
			workspace.actorId
		)
		expect((await sales.get(draft.id, workspace.actorId)).status).toBe("paid")
		expect((await payments.get(first.id, workspace.actorId)).balanceDueAfter).toBe("840.00")
		const refund = await payments.reverse(
			{ id: first.id, reason: "Synthetic reversal" },
			workspace.actorId
		)
		expect((await payments.reverse({ id: first.id }, workspace.actorId)).id).toBe(refund.id)
		const updated = await sales.get(draft.id, workspace.actorId)
		expect(Number(updated.amountPaid)).toBe(840)
		expect(Number(updated.balanceDue)).toBe(280)
		expect((await payments.get(first.id, workspace.actorId)).balanceDueAfter).toBe("840.00")
		expect(refund.balanceDueAfter).toBe("280.00")
		const receipts = await bookRows("cash_receipts")
		expect(receipts).toHaveLength(3)
		expect(receipts.reduce((sum, row) => sum + Number(row.grossAmount), 0)).toBe(840)
		const documents = await db
			.select()
			.from(transactionDocuments)
			.where(eq(transactionDocuments.invoiceId, draft.id))
		const originalReceipt = documents.find(
			row => row.paymentId === first.id && row.kind === "payment-receipt"
		)!
		expect(originalReceipt.snapshot).toMatchObject({
			payment: { amount: "280.00", balanceBefore: "1120.00", balanceAfter: "840.00" },
		})
		expect(documents.filter(row => row.kind === "payment-receipt")).toHaveLength(2)
		expect(documents.filter(row => row.kind === "refund-receipt")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(4)
	})

	it("PO creation/approval posts nothing; its paid invoice posts one purchase and one cash settlement with PO references", async () => {
		const lines = [{ description: "Synthetic paper", quantity: 2, unitCost: 500, taxAmount: 120 }]
		const order = await ap.createPurchaseOrder(
			{
				supplierId: workspace.supplierId,
				poDate: "2026-10-21",
				referenceNo: `SUPPLIER-ORDER-${randomUUID()}`,
				lines,
			},
			workspace.actorId
		)
		expect(order.hasLinkedInvoice).toBe(false)
		expect(Number(order.amountPaid)).toBe(0)
		expect(Number(order.balanceDue)).toBe(1120)
		expect(await companyEntries()).toHaveLength(0)
		expect(await bookRows("purchases_book")).toHaveLength(0)
		expect(await bookRows("cash_disbursements")).toHaveLength(0)
		await ap.approvePurchaseOrder({ id: order.id }, workspace.actorId)
		expect(await companyEntries()).toHaveLength(0)
		expect(await bookRows("purchases_book")).toHaveLength(0)
		expect(await bookRows("cash_disbursements")).toHaveLength(0)
		const input = {
			supplierId: workspace.supplierId,
			purchaseOrderId: order.id,
			invoiceNo: `PUR-${randomUUID()}`,
			invoiceDate: "2026-10-21",
			hasReceipt: true,
			lines,
			cashDisbursement: {
				paymentMethod: "cash" as const,
				paymentReference: "paid-purchase",
				paidAt: "2026-10-21",
			},
		}
		const invoice = await ap.createInvoice(input, workspace.actorId)
		expect(invoice.postingStatus).toBe("posted")
		expect(invoice.paymentStatus).toBe("paid")
		expect(Number(invoice.amountPaid)).toBe(1120)
		expect(Number(invoice.balanceDue)).toBe(0)
		expect(invoice.bookRecordIds).toHaveLength(1)
		expect((await ap.createInvoice(input, workspace.actorId)).id).toBe(invoice.id)
		const purchases = await bookRows("purchases_book")
		expect(purchases).toHaveLength(1)
		const purchase = purchases[0]!
		const expectedReference = {
			purchaseOrderId: order.id,
			purchaseOrderNo: order.poNo,
			purchaseOrderReferenceNo: order.referenceNo,
			referenceNo: `AP-${invoice.id}`,
			invoiceNo: invoice.invoiceNo,
			grossAmount: "1120.00",
		}
		expect(purchase).toMatchObject(expectedReference)
		expect(await books.get(purchase.id, workspace.actorId)).toMatchObject(expectedReference)
		expect(await bookRows("cash_disbursements")).toHaveLength(1)
		expect((await ap.getPurchaseOrder(order.id, workspace.actorId)).hasLinkedInvoice).toBe(true)
		await expect(
			ap.createInvoice({ ...input, invoiceNo: `SECOND-${randomUUID()}` }, workspace.actorId)
		).rejects.toThrow(/already has a supplier invoice/i)
		await expect(
			ap.createVoucher(
				{ purchaseOrderId: order.id, amount: 1, paymentMethod: "cash", payImmediately: true },
				workspace.actorId
			)
		).rejects.toThrow(/already has a supplier invoice/i)
		expect(await bookRows("purchases_book")).toHaveLength(1)
		expect(await bookRows("cash_disbursements")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(2)
	})

	it("a direct paid purchase invoice keeps PO metadata empty and posts its settlement once", async () => {
		const invoice = await ap.createInvoice(
			{
				supplierId: workspace.supplierId,
				invoiceNo: `DIRECT-${randomUUID()}`,
				invoiceDate: "2026-10-21",
				lines: [{ description: "Direct synthetic purchase", quantity: 1, unitCost: 100 }],
				cashDisbursement: { paymentMethod: "cash", paidAt: "2026-10-21" },
			},
			workspace.actorId
		)
		const purchases = await bookRows("purchases_book")
		expect(purchases).toHaveLength(1)
		expect(purchases[0]).toMatchObject({
			purchaseOrderId: null,
			purchaseOrderNo: null,
			purchaseOrderReferenceNo: null,
			referenceNo: `AP-${invoice.id}`,
		})
		expect(await bookRows("cash_disbursements")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(2)
	})

	it("manual PO advances post only cash disbursements and reverse once", async () => {
		const order = await ap.createPurchaseOrder(
			{
				supplierId: workspace.supplierId,
				poDate: "2026-10-21",
				lines: [{ description: "Synthetic paper", quantity: 2, unitCost: 500, taxAmount: 120 }],
			},
			workspace.actorId
		)
		const first = await ap.createVoucher(
			{
				purchaseOrderId: order.id,
				amount: 120,
				paymentMethod: "cash",
				paymentReference: "purchase-first",
				paidAt: "2026-10-21",
				payImmediately: true,
			},
			workspace.actorId
		)
		const final = await ap.createVoucher(
			{
				purchaseOrderId: order.id,
				amount: 1000,
				paymentMethod: "bank_transfer",
				paymentReference: "purchase-final",
				paidAt: "2026-10-21",
				payImmediately: true,
			},
			workspace.actorId
		)
		expect(
			(
				await ap.createVoucher(
					{
						purchaseOrderId: order.id,
						amount: 1000,
						paymentMethod: "bank_transfer",
						paymentReference: "purchase-final",
						paidAt: "2026-10-21",
						payImmediately: true,
					},
					workspace.actorId
				)
			).id
		).toBe(final.id)
		await ap.reverseVoucher({ id: first.id }, workspace.actorId)
		await ap.reverseVoucher({ id: first.id }, workspace.actorId)
		const updated = await ap.getPurchaseOrder(order.id, workspace.actorId)
		expect(Number(updated.amountPaid)).toBe(1000)
		expect(Number(updated.balanceDue)).toBe(120)
		const disbursements = await bookRows("cash_disbursements")
		expect(disbursements).toHaveLength(3)
		expect(disbursements.reduce((sum, row) => sum + Number(row.grossAmount), 0)).toBe(1000)
		expect(disbursements.every(row => row.invoiceNo === null && Number(row.vatAmount) === 0)).toBe(
			true
		)
		expect(await bookRows("purchases_book")).toHaveLength(0)
		expect(
			await db
				.select()
				.from(apSupplierInvoices)
				.where(eq(apSupplierInvoices.companyId, workspace.companyId))
		).toHaveLength(0)
		expect(await assertBalancedEntries()).toHaveLength(3)
	})

	it("concurrent collections cannot overpay the same invoice", async () => {
		const draft = await sales.create(invoiceInput("credit", "100"), {}, workspace.actorId)
		await sales.post(draft.id, workspace.actorId)
		const attempts = await Promise.allSettled(
			["concurrent-one", "concurrent-two"].map(referenceNo =>
				payments.create(
					{
						salesInvoiceId: draft.id,
						tenderType: "cash",
						amountTendered: "80",
						amountApplied: "80",
						referenceNo,
					},
					workspace.actorId
				)
			)
		)
		expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(attempts.filter(result => result.status === "rejected")).toHaveLength(1)
		expect(Number((await sales.get(draft.id, workspace.actorId)).balanceDue)).toBe(20)
		expect(await bookRows("cash_receipts")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(2)
	})

	it("concurrent supplier advances cannot overpay the same purchase order", async () => {
		const order = await ap.createPurchaseOrder(
			{
				supplierId: workspace.supplierId,
				poDate: "2026-10-21",
				lines: [{ description: "Synthetic item", quantity: 1, unitCost: 100 }],
			},
			workspace.actorId
		)
		const attempts = await Promise.allSettled(
			["ap-concurrent-one", "ap-concurrent-two"].map(paymentReference =>
				ap.createVoucher(
					{
						purchaseOrderId: order.id,
						amount: 80,
						paymentMethod: "cash",
						paymentReference,
						paidAt: "2026-10-21",
						payImmediately: true,
					},
					workspace.actorId
				)
			)
		)
		expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1)
		expect(attempts.filter(result => result.status === "rejected")).toHaveLength(1)
		expect(Number((await ap.getPurchaseOrder(order.id, workspace.actorId)).balanceDue)).toBe(20)
		expect(await bookRows("purchases_book")).toHaveLength(0)
		expect(await bookRows("cash_disbursements")).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(1)
	})

	it("cash sales and collections on other invoices can post concurrently without shared-account deadlocks", async () => {
		for (let index = 0; index < 5; index += 1) {
			const credit = await sales.create(invoiceInput("credit", "100"), {}, workspace.actorId)
			await sales.post(credit.id, workspace.actorId)
			const [cashSale, collection] = await Promise.all([
				sales.create(invoiceInput("cash", "100"), {}, workspace.actorId),
				payments.create(
					{
						salesInvoiceId: credit.id,
						tenderType: "cash",
						amountTendered: "100",
						amountApplied: "100",
						referenceNo: `cross-source-${index}`,
					},
					workspace.actorId
				),
			])
			expect(cashSale.postingError).toBeUndefined()
			expect(cashSale.status).toBe("paid")
			expect(collection.status).toBe("posted")
		}
		expect(await bookRows("sales_book")).toHaveLength(10)
		expect(await bookRows("cash_receipts")).toHaveLength(10)
		expect(await assertBalancedEntries()).toHaveLength(20)
	})

	it("concurrent identical canonical source requests return the same journal and batch", async () => {
		const canonical = new CanonicalPostingService()
		const input = {
			companyId: workspace.companyId,
			entryDate: new Date("2026-10-21T00:00:00Z"),
			sourceModule: "source-flow-test",
			sourceDocumentType: "idempotency-check",
			sourceDocumentId: randomUUID(),
			sourceReference: "SYNTHETIC-IDEMPOTENCY",
			description: "Synthetic duplicate-source check",
			postedById: workspace.actorId,
			lines: [
				{ accountCode: "1010", debit: 10, credit: 0 },
				{ accountCode: "4010", debit: 0, credit: 10 },
			],
		}
		const [first, repeated] = await Promise.all([
			db.transaction(tx => canonical.postWithinTransaction(tx, input)),
			db.transaction(tx => canonical.postWithinTransaction(tx, input)),
		])
		expect(repeated.journalEntryId).toBe(first.journalEntryId)
		expect(repeated.batchId).toBe(first.batchId)
		expect([first.created, repeated.created].filter(Boolean)).toHaveLength(1)
		expect(await assertBalancedEntries()).toHaveLength(1)
	})

	it("a timed journal near month end keeps its Manila date and October posting period", async () => {
		const canonical = new CanonicalPostingService()
		await db.transaction(tx =>
			canonical.postWithinTransaction(tx, {
				companyId: workspace.companyId,
				entryDate: new Date("2026-09-30T16:30:00Z"),
				sourceModule: "source-flow-test",
				sourceDocumentType: "manila-date",
				sourceDocumentId: randomUUID(),
				sourceReference: "SYNTHETIC-MANILA-DATE",
				description: "Synthetic business date boundary",
				postedById: workspace.actorId,
				lines: [
					{ accountCode: "1010", debit: 10, credit: 0 },
					{ accountCode: "4010", debit: 0, credit: 10 },
				],
			})
		)
		const [journal] = await ledger.listJournalEntries({}, workspace.actorId)
		expect(journal).toMatchObject({ entryDate: "2026-10-01", period: "October 2026" })
		const activity = await ledger.getAccountLedger(
			{ accountCode: "1010", dateFrom: "2026-10-01", dateTo: "2026-10-01" },
			workspace.actorId
		)
		expect(activity.lines).toHaveLength(1)
		expect(Number(activity.totalDebit)).toBe(10)
	})

	it("closed period leaves no orphaned purchase invoice or journal/book row", async () => {
		await db.insert(glPeriods).values({
			companyId: workspace.companyId,
			fiscalYear: "2026",
			periodNo: 10,
			label: "October2026",
			status: "Closed",
		})
		await expect(
			ap.createInvoice(
				{
					supplierId: workspace.supplierId,
					invoiceNo: "CLOSED-PERIOD",
					invoiceDate: "2026-10-21",
					lines: [{ description: "Synthetic item", quantity: 1, unitCost: 100 }],
					cashDisbursement: { paymentMethod: "cash", paidAt: "2026-10-21" },
				},
				workspace.actorId
			)
		).rejects.toThrow(/closed/i)
		expect(
			await db
				.select()
				.from(apSupplierInvoices)
				.where(eq(apSupplierInvoices.companyId, workspace.companyId))
		).toHaveLength(0)
		expect(await companyEntries()).toHaveLength(0)
		expect(await bookRows("purchases_book")).toHaveLength(0)
		expect(await bookRows("cash_disbursements")).toHaveLength(0)
		expect(
			await db.select().from(apVouchers).where(eq(apVouchers.companyId, workspace.companyId))
		).toHaveLength(0)
	})

	it("failed cash collection leaves a retryable draft with no posted sale, receipt or journal", async () => {
		await db
			.update(chartOfAccounts)
			.set({ isActive: false })
			.where(
				and(
					eq(chartOfAccounts.companyId, workspace.companyId),
					eq(chartOfAccounts.accountCode, "1010")
				)
			)
		const draft = await sales.create(invoiceInput("cash"), {}, workspace.actorId)
		expect(draft.status).toBe("draft")
		expect(draft.postingError).toMatch(/1010|cash|account/i)
		expect(await companyEntries()).toHaveLength(0)
		expect(await bookRows("sales_book")).toHaveLength(0)
		expect(await bookRows("cash_receipts")).toHaveLength(0)
		expect(
			await db.select().from(salesPayments).where(eq(salesPayments.salesInvoiceId, draft.id))
		).toHaveLength(0)
		await db
			.update(chartOfAccounts)
			.set({ isActive: true })
			.where(
				and(
					eq(chartOfAccounts.companyId, workspace.companyId),
					eq(chartOfAccounts.accountCode, "1010")
				)
			)
		expect((await sales.post(draft.id, workspace.actorId)).status).toBe("paid")
		expect(await assertBalancedEntries()).toHaveLength(2)
	})

	it("generated book entries are immutable and company-scoped; generated GL reversals use source workflow", async () => {
		const invoice = await sales.create(invoiceInput("cash"), {}, workspace.actorId)
		const other = await seedWorkspace()
		const row = (await bookRows("sales_book"))[0]!
		await expect(books.get(row.id, other.actorId)).rejects.toThrow()
		await expect(books.list({ companyId: other.companyId }, workspace.actorId)).rejects.toThrow()
		await expect(
			books.update({ id: row.id, description: "Unsynchronized edit" }, workspace.actorId)
		).rejects.toThrow()
		await expect(books.remove(row.id, workspace.actorId)).rejects.toThrow()
		await expect(
			ledger.reverseJournalEntry(
				invoice.canonicalJournalEntryId!,
				"Synthetic guard check",
				workspace.actorId
			)
		).rejects.toThrow()
		expect(await bookRows("sales_book")).toHaveLength(1)
	})

	it("mixed VAT/exempt/zero-rated invoice retains every source bucket in sales and receipt books", async () => {
		const input = invoiceInput("cash")
		input.lineItems.push(
			{
				productServiceId: workspace.exemptProductId,
				description: "Synthetic exempt service",
				quantity: "1",
				unitPrice: "500",
				discountAmount: "0",
				taxConfigId: workspace.exemptId,
				vatInclusive: true,
			},
			{
				productServiceId: workspace.zeroProductId,
				description: "Synthetic zero-rated service",
				quantity: "1",
				unitPrice: "300",
				discountAmount: "0",
				taxConfigId: workspace.zeroId,
				vatInclusive: true,
			}
		)
		const invoice = await sales.create(input, {}, workspace.actorId)
		expect(invoice.postingError).toBeUndefined()
		for (const kind of ["sales_book", "cash_receipts"] as const) {
			const rows = await bookRows(kind)
			expect(rows).toHaveLength(1)
			expect(rows[0]).toMatchObject({
				grossAmount: "1920.00",
				vatAmount: "120.00",
				vatableAmount: "1120.00",
				taxExemptAmount: "500.00",
				zeroRatedAmount: "300.00",
			})
		}
		expect(await assertBalancedEntries()).toHaveLength(2)
	})
	it("2550Q generates from posted sources, survives payments and refresh, saves reviewed credits, and links the final 0605 amount", async () => {
		await db
			.update(companies)
			.set({
				legalName: "2550Q E2E TEST COMPANY",
				tin: String(randomInt(100000000, 999999999)),
				rdoCode: "045",
				registeredEmail: "vat-e2e@example.invalid",
				registeredTaxTypes: ["2550Q", "0605"].map(formType => ({
					id: formType,
					taxType: "VAT",
					formType,
					filingStartDate: "2026-01-01",
					filingFrequency: "quarterly",
					filingDueDate: "25 days",
				})),
			})
			.where(eq(companies.id, workspace.companyId))
		await db
			.update(taxConfigurations)
			.set({
				effectiveFrom: new Date("2026-01-01"),
				isDefault: true,
				birPaymentTaxTypeCode: "VT",
				birPaymentAtc: "VB010",
			})
			.where(eq(taxConfigurations.id, workspace.vatId))
		const bir = new BirComplianceService()
		const period = { periodStart: "2026-10-01", periodEnd: "2026-12-31" }
		const nil = await bir.prefillForm({ formType: "2550Q", ...period }, workspace.actorId)
		expect(nil.formData.nilReturn).toBe(true)
		const draft = await sales.create(invoiceInput("credit", "112000.00"), {}, workspace.actorId)
		expect((await bir.preview2550Q(period, workspace.actorId)).sourceCount).toBe(0)
		await sales.post(draft.id, workspace.actorId)
		const purchase = await ap.createInvoice(
			{
				supplierId: workspace.supplierId,
				invoiceNo: "VAT-PUR-" + randomUUID(),
				invoiceDate: "2026-10-21",
				hasReceipt: true,
				lines: [{ description: "VAT E2E purchase", quantity: 1, unitCost: 50000, taxAmount: 6000 }],
				cashDisbursement: {
					paymentMethod: "cash",
					paymentReference: "VAT-E2E-disbursement",
					paidAt: "2026-10-21",
				},
			},
			workspace.actorId
		)
		const generated = await bir.prefillForm({ formType: "2550Q", ...period }, workspace.actorId)
		expect(generated.reportRun!.summary).toMatchObject({
			vatableSales: "100000.00",
			outputVat: "12000.00",
			inputVat: "6000.00",
			vatPayable: "6000.00",
			sourceCount: 2,
		})
		expect(generated.formData.domesticPurchasesInputTax).toBe("0.00")
		const review = (generated.formData.purchaseReviewRows as VatPurchaseReview[]).map(row => ({
			...row,
			category: "domestic" as const,
			inputUse: "taxable" as const,
			evidence: "Synthetic invoice checked for VAT E2E",
		}))
		const data = {
			...generated.formData,
			purchaseReviewRows: review,
			inputTaxCarriedOver: "1000.00",
			withholdingRows: [
				{
					periodCovered: "Q4 2026",
					agentName: "E2E agent",
					incomePayment: "10000.00",
					taxWithheld: "500.00",
				},
			],
			surcharge: "100.00",
			adjustmentsReviewed: true,
			domesticPurchasesInputTax: "999999.00",
		}
		const input = {
			formType: "2550Q",
			reportRunId: generated.reportRun!.id,
			filingYear: 2026,
			...period,
			formNumber: "VAT-E2E-" + randomUUID(),
			formData: data,
			templatePath: "/bir-forms/2550Q-April-2024-ENCS-Final.pdf",
			status: "generated" as const,
		}
		const saved = await bir.saveForm(input, workspace.actorId)
		expect(saved.formData.domesticPurchasesInputTax).toBe("6000.00")
		expect(calculateVatReturn(saved.formData)).toMatchObject({
			netVatPayable: 5000,
			taxStillPayable: 4500,
			totalAmountPayable: 4600,
		})
		await payments.create(
			{
				salesInvoiceId: draft.id,
				tenderType: "cash",
				amountTendered: "112000",
				amountApplied: "112000",
				referenceNo: "VAT-E2E-collection",
			},
			workspace.actorId
		)
		const purchaseSettlement = await ap.createVoucher(
			{
				supplierInvoiceId: purchase.id,
				amount: 56000,
				paymentMethod: "cash",
				paymentReference: "VAT-E2E-disbursement",
				paidAt: "2026-10-21",
				payImmediately: true,
			},
			workspace.actorId
		)
		expect(purchaseSettlement.status).toBe("paid")
		expect(await bookRows("cash_disbursements")).toHaveLength(1)
		const refreshed = await bir.prefillForm({ formType: "2550Q", ...period }, workspace.actorId)
		expect(refreshed.reportRun!.id).toBe(generated.reportRun!.id)
		expect(refreshed.reportRun!.summary.sourceCount).toBe(2)
		const reopened = await bir.getForm(saved.id, workspace.actorId)
		expect(reopened.formData.withholdingRows).toEqual(data.withholdingRows)
		expect(
			mergeVatPurchaseReviews(
				refreshed.formData.purchaseReviewRows as VatPurchaseReview[],
				reopened.formData.purchaseReviewRows
			)[0]?.inputUse
		).toBe("taxable")
		await bir.setFormStatus({ id: saved.id, status: "reviewed" }, workspace.actorId)
		await bir.setFormStatus({ id: saved.id, status: "finalized" }, workspace.actorId)
		const payment = await bir.prefillForm(
			{ formType: "0605", reportRunId: generated.reportRun!.id, ...period },
			workspace.actorId
		)
		expect(payment.supported).toBe(true)
		expect(payment.formData).toMatchObject({ basicTax: "4500.00", surcharge: "100.00" })
		await expect(bir.saveForm({ ...input, id: saved.id }, workspace.actorId)).rejects.toThrow(
			/immutable/
		)
	})
})
