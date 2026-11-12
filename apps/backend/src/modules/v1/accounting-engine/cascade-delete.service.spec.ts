import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import { type CascadeScope, type DrizzleCascadeDatabase } from "./cascade-delete.database"
import { createUniverseRead, loadCascadeTables } from "./cascade-delete.load"
import { applyOperationToTables } from "./cascade-delete.plan"
import { CascadeDeleteService } from "./cascade-delete.service"
import { emptyCascadeTables, type CascadeRequest, type CascadeTables } from "./cascade-delete.types"

jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))

const requireActor = requireCompanyActor as jest.MockedFunction<typeof requireCompanyActor>
const canWrite = canWriteCompanyAccounting as jest.MockedFunction<typeof canWriteCompanyAccounting>

function invoice(overrides: Partial<CascadeTables["salesInvoices"][number]> = {}) {
	return {
		id: 1,
		companyId: "co-a",
		receiptNo: "OR-1",
		invoiceNo: "SI-1",
		status: "paid",
		netAmount: "100.00",
		amountPaid: "100.00",
		balanceDue: "0.00",
		zReadingId: null,
		lockedAt: null,
		customerId: null,
		...overrides,
	}
}

class MemoryDatabase {
	audits: Array<{ table: string; type: string; oldValues: Record<string, unknown>[] }> = []
	failOnTable: string | null = null
	transactions = 0

	constructor(public tables: CascadeTables) {}

	async locate(request: CascadeRequest) {
		const id = request.id
		switch (request.entityType) {
			case "sales_invoice": {
				const row = this.tables.salesInvoices.find(item => String(item.id) === id)
				return row ? { companyId: row.companyId } : null
			}
			case "sales_payment": {
				const payment = this.tables.salesPayments.find(item => String(item.id) === id)
				const parent = this.tables.salesInvoices.find(item => item.id === payment?.salesInvoiceId)
				return parent ? { companyId: parent.companyId } : null
			}
			case "ap_supplier_invoice": {
				const row = this.tables.apSupplierInvoices.find(item => String(item.id) === id)
				return row?.companyId ? { companyId: row.companyId } : null
			}
			case "looseleaf_source_document": {
				const row = this.tables.looseleafSourceDocuments.find(item => String(item.id) === id)
				return row ? { companyId: row.companyId } : null
			}
			case "customer": {
				const row = this.tables.customers.find(item => String(item.id) === id)
				return row ? { companyId: row.companyId } : null
			}
			case "billing_record": {
				const row = this.tables.billingRecords.find(item => String(item.id) === id)
				return row ? { companyId: null } : null
			}
			default:
				return null
		}
	}

	async load(companyId: string, request: CascadeRequest) {
		return loadCascadeTables(createUniverseRead(this.tables), companyId, request)
	}

	async transaction<T>(work: (scope: CascadeScope) => Promise<T>) {
		this.transactions += 1
		const snapshot = structuredClone(this.tables)
		const audits = structuredClone(this.audits)
		try {
			return await work({
				lock: async () => undefined,
				load: (companyId, request) => this.load(companyId, request),
				enableBypass: async () => undefined,
				apply: async operation => {
					if (operation.type === "delete" && operation.table === this.failOnTable) {
						throw new Error("forced failure")
					}
					applyOperationToTables(this.tables, operation)
					this.audits.push({
						table: operation.table,
						type: operation.type,
						oldValues: operation.oldValues,
					})
				},
			})
		} catch (error) {
			this.tables = snapshot
			this.audits = audits
			throw error
		}
	}
}

function serviceFor(tables: CascadeTables) {
	const database = new MemoryDatabase(tables)
	const service = new CascadeDeleteService(database as unknown as DrizzleCascadeDatabase)
	return { service, database }
}

function allow(companyId = "co-a") {
	requireActor.mockResolvedValue({
		id: "user-1",
		companyId,
		name: "Anton",
		email: "anton@example.com",
		role: "accountant",
		isAdmin: false,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
	})
	canWrite.mockReturnValue(true)
}

function cashSale(): CascadeTables {
	const tables = emptyCascadeTables()
	tables.salesInvoices.push(
		invoice(),
		invoice({ id: 2, invoiceNo: "SI-2", receiptNo: "OR-2", companyId: "co-a" })
	)
	tables.salesInvoices.push(
		invoice({ id: 9, invoiceNo: "SI-9", receiptNo: "OR-9", companyId: "co-b" })
	)
	tables.salesInvoiceLines.push({ id: 10, salesInvoiceId: 1, description: "Item", lineNo: 1 })
	tables.salesPayments.push(
		{
			id: 20,
			salesInvoiceId: 1,
			amount: "100.00",
			referenceNo: "AUTO-CASH-1",
			status: "posted",
		},
		{
			id: 21,
			salesInvoiceId: 2,
			amount: "5.00",
			referenceNo: "OTHER",
			status: "posted",
		}
	)
	tables.glJournalEntries.push(
		{
			id: 100,
			companyId: "co-a",
			referenceNo: "GJ-SI",
			period: "October 2026",
			fiscalYear: "2026",
			entryDate: "2026-10-02",
			sourceModule: "sales-invoice",
			sourceDocumentType: "sales_invoice",
			sourceDocumentId: "1",
			isManual: false,
		},
		{
			id: 200,
			companyId: "co-a",
			referenceNo: "GJ-PAY",
			period: "October 2026",
			fiscalYear: "2026",
			entryDate: "2026-10-02",
			sourceModule: "payments",
			sourceDocumentType: "sales_payment",
			sourceDocumentId: "20",
			isManual: false,
		}
	)
	tables.glJournalEntryLines.push(
		{ id: 101, entryId: 100, lineNo: 1 },
		{ id: 201, entryId: 200, lineNo: 1 }
	)
	tables.journalBatches.push(
		{
			id: 300,
			companyId: "co-a",
			batchNo: "B-SI",
			sourceModule: "sales-invoice",
			sourceDocumentType: "sales_invoice",
			sourceRecordId: "1",
			journalEntryId: 100,
		},
		{
			id: 400,
			companyId: "co-a",
			batchNo: "B-PAY",
			sourceModule: "payments",
			sourceDocumentType: "sales_payment",
			sourceRecordId: "20",
			journalEntryId: 200,
		}
	)
	tables.journalBatchLines.push({ id: 301, batchId: 300 }, { id: 401, batchId: 400 })
	tables.looseleafSourceDocuments.push(
		{
			id: 500,
			companyId: "co-a",
			journalKind: "sales_book",
			referenceNo: "SB-1",
			sourceModule: "sales-invoice",
			sourceRecordId: "1",
			canonicalJournalEntryId: 100,
		},
		{
			id: 600,
			companyId: "co-a",
			journalKind: "cash_receipts",
			referenceNo: "CR-1",
			sourceModule: "payments",
			sourceRecordId: "20",
			canonicalJournalEntryId: 200,
		}
	)
	tables.transactionDocuments.push(
		{
			id: "doc-invoice",
			companyId: "co-a",
			invoiceId: 1,
			paymentId: null,
			documentNumber: "SI-1",
			kind: "invoice",
			pdfBytes: Buffer.from("secret-pdf"),
			storageKey: "private/si-1.pdf",
			snapshot: { cardholderSignature: "signed" },
		},
		{
			id: "doc-payment",
			companyId: "co-a",
			invoiceId: 1,
			paymentId: 20,
			documentNumber: "AUTO-CASH-1",
			kind: "payment-receipt",
			pdfBytes: Buffer.from("secret-receipt"),
			storageKey: "private/pay-20.pdf",
		}
	)
	return tables
}

describe("cascade delete", () => {
	beforeEach(() => {
		jest.resetAllMocks()
		allow()
	})

	it("hard-deletes a posted cash invoice and every generated payment, journal, batch, book, and document row", async () => {
		const { service, database } = serviceFor(cashSale())
		const preview = await service.preview("user-1", { entityType: "sales_invoice", id: "1" })
		const order = preview.rows.map(row => row.table)
		expect(order.indexOf("transactionDocuments")).toBeLessThan(order.indexOf("salesPayments"))
		expect(order.indexOf("salesPayments")).toBeLessThan(order.indexOf("salesInvoices"))
		expect(preview.rows.map(row => `${row.table}:${row.id}`)).toEqual(
			expect.arrayContaining([
				"salesPayments:20",
				"glJournalEntries:100",
				"glJournalEntries:200",
				"journalBatches:300",
				"journalBatches:400",
				"looseleafSourceDocuments:500",
				"looseleafSourceDocuments:600",
				"transactionDocuments:doc-invoice",
				"transactionDocuments:doc-payment",
				"salesInvoiceLines:10",
				"salesInvoices:1",
			])
		)

		await service.remove("user-1", { entityType: "sales_invoice", id: "1" })

		expect(database.tables.salesInvoices.map(row => row.id)).toEqual([2, 9])
		expect(database.tables.salesPayments.map(row => row.id)).toEqual([21])
		expect(database.tables.salesInvoiceLines).toEqual([])
		expect(database.tables.glJournalEntries).toEqual([])
		expect(database.tables.glJournalEntryLines).toEqual([])
		expect(database.tables.journalBatches).toEqual([])
		expect(database.tables.journalBatchLines).toEqual([])
		expect(database.tables.looseleafSourceDocuments).toEqual([])
		expect(database.tables.transactionDocuments).toEqual([])
		expect(JSON.stringify(database.audits)).not.toContain("secret-pdf")
		expect(JSON.stringify(database.audits)).not.toContain("private/si-1.pdf")
		expect(JSON.stringify(database.audits)).not.toContain("cardholderSignature")
	})

	it("recomputes the invoice when only a receipt is deleted and leaves sibling receipts", async () => {
		const tables = cashSale()
		tables.salesInvoices[0] = invoice({
			netAmount: "140.00",
			amountPaid: "140.00",
			balanceDue: "0.00",
			status: "paid",
		})
		tables.salesPayments.push({
			id: 22,
			salesInvoiceId: 1,
			amount: "40.00",
			referenceNo: "RCPT-22",
			status: "posted",
		})
		const { service, database } = serviceFor(tables)
		await service.remove("user-1", { entityType: "sales_payment", id: "20" })
		const updated = database.tables.salesInvoices.find(row => row.id === 1)
		expect(updated).toMatchObject({
			amountPaid: "40.00",
			balanceDue: "100.00",
			status: "partially_paid",
		})
		expect(database.tables.salesPayments.map(row => row.id).sort()).toEqual([21, 22])
		expect(database.tables.glJournalEntries.map(row => row.id)).toEqual([100])
		expect(database.tables.looseleafSourceDocuments.map(row => row.id)).toEqual([500])
		expect(database.tables.transactionDocuments.map(row => row.id)).toEqual(["doc-invoice"])
		expect(database.tables.journalBatches.map(row => row.id)).toEqual([300])
	})

	it("hard-deletes an AP bill, its voucher, journals, and books, and unlinks EWT", async () => {
		const tables = emptyCascadeTables()
		tables.apSupplierInvoices.push({
			id: 5,
			companyId: "co-a",
			invoiceNo: "BILL-5",
			totalAmount: "50.00",
			amountPaid: "50.00",
			balanceDue: "0.00",
			paymentStatus: "paid",
		})
		tables.apSupplierInvoiceLines.push({ id: 51, supplierInvoiceId: 5, description: "Goods" })
		tables.apVouchers.push({
			id: 6,
			companyId: "co-a",
			voucherNo: "V-6",
			supplierInvoiceId: 5,
			amount: "50.00",
			status: "paid",
		})
		tables.glJournalEntries.push(
			{
				id: 501,
				companyId: "co-a",
				referenceNo: "GJ-BILL",
				period: "October 2026",
				fiscalYear: "2026",
				sourceModule: "accounts-payable",
				sourceDocumentType: "ap_supplier_invoice",
				sourceDocumentId: "5",
			},
			{
				id: 601,
				companyId: "co-a",
				referenceNo: "GJ-VCH",
				period: "October 2026",
				fiscalYear: "2026",
				sourceModule: "accounts-payable",
				sourceDocumentType: "ap_voucher_payment",
				sourceDocumentId: "6",
			},
			{
				id: 602,
				companyId: "co-a",
				referenceNo: "GJ-VCH-R",
				period: "October 2026",
				fiscalYear: "2026",
				sourceModule: "accounts-payable",
				sourceDocumentType: "ap_voucher_reversal",
				sourceDocumentId: "6",
				reversedEntryId: 601,
			}
		)
		tables.glJournalEntryLines.push({ id: 701, entryId: 501, lineNo: 1 })
		tables.finalWithholdingEvents.push({ id: 8, journalLineId: 701, purchaseInvoiceId: 5 })
		tables.looseleafSourceDocuments.push(
			{
				id: 80,
				companyId: "co-a",
				journalKind: "purchases_book",
				referenceNo: "PB-5",
				sourceModule: "accounts-payable",
				sourceRecordId: "5",
			},
			{
				id: 81,
				companyId: "co-a",
				journalKind: "cash_disbursements",
				referenceNo: "CD-6",
				sourceModule: "accounts-payable",
				sourceRecordId: "6",
			},
			{
				id: 82,
				companyId: "co-a",
				journalKind: "cash_disbursements",
				referenceNo: "CD-6-R",
				sourceModule: "accounts-payable-reversal",
				sourceRecordId: "6",
				reversalOfId: 81,
			}
		)
		tables.ewtReturnDetails.push({ id: 9, invoiceId: 5, returnId: 4, atc: "WI010" })
		tables.ewtReturns.push({ id: 4, companyId: "co-a", formType: "0619-E", status: "Draft" })
		const { service, database } = serviceFor(tables)
		const preview = await service.preview("user-1", { entityType: "ap_supplier_invoice", id: "5" })
		expect(preview.rows.findIndex(row => row.table === "apVouchers")).toBeLessThan(
			preview.rows.findIndex(row => row.table === "apSupplierInvoices")
		)
		expect(preview.rows.findIndex(row => row.table === "finalWithholdingEvents")).toBeLessThan(
			preview.rows.findIndex(row => row.table === "glJournalEntryLines")
		)
		await service.remove("user-1", { entityType: "ap_supplier_invoice", id: "5" })
		expect(database.tables.apSupplierInvoices).toEqual([])
		expect(database.tables.apVouchers).toEqual([])
		expect(database.tables.apSupplierInvoiceLines).toEqual([])
		expect(database.tables.glJournalEntries).toEqual([])
		expect(database.tables.finalWithholdingEvents).toEqual([])
		expect(database.tables.looseleafSourceDocuments).toEqual([])
		expect(database.tables.ewtReturnDetails).toEqual([
			expect.objectContaining({ id: 9, invoiceId: null }),
		])
	})

	it("deletes a generated looseleaf row by deleting its source document", async () => {
		const { service, database } = serviceFor(cashSale())
		const preview = await service.preview("user-1", {
			entityType: "looseleaf_source_document",
			id: "500",
		})
		expect(preview.entityType).toBe("sales_invoice")
		expect(preview.documentNumber).toBe("SI-1")
		expect(preview.resolvedFrom).toMatchObject({
			entityType: "looseleaf_source_document",
			entityId: "500",
			documentNumber: "SB-1",
		})
		await service.remove("user-1", { entityType: "looseleaf_source_document", id: "500" })
		expect(database.tables.salesInvoices.map(row => row.id)).toEqual([2, 9])
		expect(database.tables.looseleafSourceDocuments).toEqual([])
		expect(database.tables.salesPayments.map(row => row.id)).toEqual([21])
	})

	it("rolls back the whole delete when a later statement fails", async () => {
		const { service, database } = serviceFor(cashSale())
		database.failOnTable = "salesPayments"
		await expect(
			service.remove("user-1", { entityType: "sales_invoice", id: "1" })
		).rejects.toThrow("forced failure")
		expect(database.tables.transactionDocuments.map(row => row.id).sort()).toEqual([
			"doc-invoice",
			"doc-payment",
		])
		expect(database.tables.salesPayments.map(row => row.id)).toEqual(
			expect.arrayContaining([20, 21])
		)
		expect(database.tables.salesInvoices.map(row => row.id)).toEqual(
			expect.arrayContaining([1, 2, 9])
		)
		expect(database.audits).toEqual([])
	})

	it("rejects a writer from another company and an account without accounting write access", async () => {
		const { service, database } = serviceFor(cashSale())
		await expect(
			service.remove("user-1", { entityType: "sales_invoice", id: "9" })
		).rejects.toBeInstanceOf(ForbiddenException)
		await expect(
			service.preview("user-1", { entityType: "sales_invoice", id: "9" })
		).rejects.toThrow("Company access denied.")

		canWrite.mockReturnValue(false)
		await expect(
			service.remove("user-1", { entityType: "sales_invoice", id: "1" })
		).rejects.toThrow("Accounting write access is required.")
		expect(database.transactions).toBe(0)
		expect(database.tables.salesInvoices.map(row => row.id)).toEqual(expect.arrayContaining([1, 9]))
	})

	it("blocks customer delete when the customer is used and lists the references", async () => {
		const tables = emptyCascadeTables()
		tables.customers.push({
			id: 3,
			companyId: "co-a",
			customerNo: "CUST-3",
			name: "Ada",
			isProtected: false,
		})
		tables.salesInvoices.push(
			invoice({ id: 4, customerId: 3, invoiceNo: "SI-4", receiptNo: "OR-4" })
		)
		const { service, database } = serviceFor(tables)
		const preview = await service.preview("user-1", { entityType: "customer", id: "3" })
		expect(preview.blocked).toBe(true)
		expect(preview.references.map(reference => reference.documentNumber)).toContain("SI-4")
		await expect(service.remove("user-1", { entityType: "customer", id: "3" })).rejects.toThrow(
			/used by/
		)
		expect(database.tables.customers).toHaveLength(1)
	})

	it("requires the document number when a closed-period or filed warning applies", async () => {
		const tables = cashSale()
		tables.salesInvoices[0] = invoice({ zReadingId: 7, lockedAt: "2026-10-02" })
		tables.zReadings.push({ id: 7, reportNo: "Z-7", closeStatus: "filed", filedAt: "2026-10-03" })
		tables.glPeriods.push({
			id: 1,
			companyId: "co-a",
			fiscalYear: "2026",
			periodNo: 10,
			label: "October 2026",
			status: "Closed",
		})
		const { service } = serviceFor(tables)
		const preview = await service.preview("user-1", { entityType: "sales_invoice", id: "1" })
		expect(preview.confirmationRequired).toBe(true)
		expect(preview.warnings.map(warning => warning.code)).toEqual(
			expect.arrayContaining(["closed_period", "z_locked", "z_filed"])
		)
		await expect(
			service.remove("user-1", { entityType: "sales_invoice", id: "1" })
		).rejects.toBeInstanceOf(BadRequestException)
		await service.remove("user-1", {
			entityType: "sales_invoice",
			id: "1",
			confirmationDocumentNumber: "SI-1",
		})
	})
})
