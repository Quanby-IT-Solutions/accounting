import { PgDialect } from "drizzle-orm/pg-core"

import {
	auditLogs,
	chartOfAccounts,
	companies,
	customers,
	looseleafSourceDocuments,
	productsServices,
	salesInvoiceLines,
	salesInvoices,
	taxConfigurations,
} from "@repo/db/schema"

import * as companyBranchScope from "@/common/security/company-branch-scope"
import { requireLiveCompanyProfile } from "@/common/security/company-readiness"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/common/security/company-readiness", () => ({
	requireLiveCompanyProfile: jest.fn(async () => undefined),
}))

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

// The real lookup reads the users table; these tests supply the signed-in company user instead.
beforeEach(() => {
	jest.spyOn(companyBranchScope, "requireCompanyBranchScope").mockImplementation(
		async (actorId, options) =>
			({
				companyId: "company-a",
				branchId: options?.requireConcrete ? 3 : null,
				actor: { id: actorId, companyId: "company-a", role: "accountant" },
			}) as never
	)
})

const manualLine = {
	unit: "roll",
	description: "DURABOND Tape 48 mm × 50 m — 2 rolls (scanned)",
	quantity: "2",
	unitPrice: "112.00",
	discountAmount: "0.00",
	vatInclusive: true,
}

const activeVat = {
	id: 7,
	companyId: "company-a",
	taxType: "vatable",
	rate: "0.12",
	isActive: true,
	outputVatAccountId: 2100,
}

function fixture(
	options: {
		tax?: Record<string, unknown>
		products?: any[]
		regime?: "vat" | "non_vat"
		additionalTaxes?: any[]
	} = {}
) {
	const tax = { ...activeVat, ...options.tax }
	const selectedTables: unknown[] = []
	const rows = new Map<unknown, any[]>([
		[
			companies,
			[
				{
					id: "company-a",
					issuingScope: "goods_and_services",
					businessTaxRegime: options.regime ?? "vat",
				},
			],
		],
		[customers, [{ id: 1, companyId: "company-a", arStatus: "good_standing" }]],
		[productsServices, options.products ?? []],
		[taxConfigurations, [tax, ...(options.additionalTaxes ?? [])]],
		[
			chartOfAccounts,
			[4700, 1200, 5000].map(id => ({
				id,
				companyId: "company-a",
				isActive: true,
				isPostingAccount: true,
			})),
		],
	])
	const select = jest.fn((selection?: { outputVatAccountId?: unknown }) => {
		let table: unknown
		const query: any = {
			from: (value: unknown) => {
				table = value
				selectedTables.push(value)
				return query
			},
			where: () => query,
			orderBy: () => query,
			limit: async () => {
				if (table === taxConfigurations && !selection?.outputVatAccountId) {
					return (rows.get(table) ?? []).filter(row => row.taxType === "vat_exempt")
				}
				return (rows.get(table) ?? []).slice(0, 1)
			},
			then: (resolve: (value: any[]) => unknown, reject: (reason: unknown) => unknown) =>
				Promise.resolve(rows.get(table) ?? []).then(resolve, reject),
		}
		return query
	})
	const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	service.documentArchive = { captureInvoice: jest.fn() }
	service.db = { select }
	service.getPostingAccountId = jest.fn(async (_db, _companyId, code) => Number(code))
	return { service, selectedTables }
}

function postingFixture(
	documentType: string,
	setup: Record<string, unknown> = { checklistComplete: true },
	series: Record<string, unknown>[] = [],
	sourceOptions: Parameters<typeof fixture>[0] = {}
) {
	const { service } = fixture(sourceOptions)
	const catalogSelect = service.db.select
	const invoice = {
		id: 5,
		companyId: "company-a",
		customerId: 1,
		invoiceNo: "000005",
		transactionNo: "TXN-5",
		transactionDate: new Date(),
		documentType,
		status: "draft",
		salesType: "credit",
		amountPaid: "0.00",
		canonicalJournalEntryId: null,
	}
	const savedLine = { ...manualLine, productServiceId: null, taxConfigId: 7 }
	const savedLines = [savedLine]
	const insertedRows: { table: unknown; value: Record<string, unknown> }[] = []
	const updatedRows: { table: unknown; value: Record<string, unknown> }[] = []
	const tx = {
		execute: jest.fn(async () => ({ rows: series })),
		select: (selection?: any) => {
			let table: unknown
			const query: any = {
				from: (value: unknown) => {
					if (value !== salesInvoices && value !== salesInvoiceLines)
						return catalogSelect(selection).from(value)
					table = value
					return query
				},
				where: () => query,
				limit: () => query,
				for: async () => [invoice],
				orderBy: async () => (table === salesInvoiceLines ? savedLines : []),
			}
			return query
		},
		update: (table: unknown) => ({
			set: (values: Record<string, unknown>) => ({
				where: async () => {
					updatedRows.push({ table, value: values })
					if (table === salesInvoices) Object.assign(invoice, values)
				},
			}),
		}),
		insert: (table: unknown) => ({
			values: jest.fn(async (value: Record<string, unknown>) => {
				insertedRows.push({ table, value })
			}),
		}),
	}
	service.db.transaction = jest.fn(async operation => operation(tx))
	service.canonicalPosting = {
		postWithinTransaction: jest.fn(async () => ({ journalEntryId: 77 })),
	}
	service.getInvoiceRow = jest.fn(async () => invoice)
	service.getCompany = jest.fn(async () => ({ issuingScope: "goods_and_services" }))
	service.getCustomer = jest.fn(async () => ({ companyId: "company-a", arStatus: "good_standing" }))
	service.db.execute = jest.fn(async () => ({ rows: [{ companyId: "company-a", ...setup }] }))
	service.get = jest.fn(async () => invoice)
	return { service, tx, savedLine, savedLines, insertedRows, updatedRows }
}

const postingRequirements = {
	companyProfile: true,
	chartOfAccounts: true,
	taxConfiguration: true,
	openingTrialBalance: true,
	documentSeries: false,
	productsServices: false,
	customers: false,
	usersRoles: false,
	companyMarkedComplete: false,
	checklistComplete: false,
}

/** Every statement only reads the saved invoice: no series lookup, lock or write. */
function expectOnlyInvoiceReads(tx: { execute: jest.Mock }) {
	const statements = tx.execute.mock.calls.map(
		([query]) => new PgDialect().sqlToQuery(query as Parameters<PgDialect["sqlToQuery"]>[0]).sql
	)
	for (const statement of statements) {
		expect(statement).toContain("SELECT to_jsonb(invoice)")
		expect(statement).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b|document_series/i)
	}
	return statements
}

describe("manual and scanned invoice lines", () => {
	it("preserves scanned description and unit without resolving a catalog product", async () => {
		const { service, selectedTables } = fixture()
		const totals = await service.computeTotals(
			[{ ...manualLine, taxConfigId: 7 }],
			"company-a",
			false,
			true
		)

		expect(totals.lines).toEqual([
			expect.objectContaining({
				productServiceId: null,
				description: manualLine.description,
				unit: "roll",
				quantity: "2.0000",
				unitPrice: "112.00",
				salesAccountId: null,
				inventoryAccountId: null,
				cogsAccountId: null,
				cogsAmount: "0.00",
				inventoryReduction: "0.00",
			}),
		])
		expect(selectedTables).not.toContain(productsServices)
		expect(totals.netAmount).toBe("224.00")
	})

	it("calculates the VAT-exclusive and discounted cash amount without charging VAT twice", async () => {
		const { service } = fixture()
		const totals = await service.computeTotals(
			[{ ...manualLine, discountAmount: "22.40", taxConfigId: 7 }],
			"company-a",
			false,
			false,
			"21.60"
		)
		expect(totals).toMatchObject({
			grossAmount: "224.00",
			discountAmount: "22.40",
			netAmount: "201.60",
			vatableAmount: "180.00",
			outputVatAmount: "21.60",
		})
		await expect(
			service.computeTotals([{ ...manualLine, taxConfigId: 7 }], "company-a", false, false, "100")
		).rejects.toThrow("VAT is calculated from the invoice lines")
	})
	it("keeps each selected mixed-sale treatment instead of using the catalog's default VAT", async () => {
		const { service } = fixture({
			products: [
				{
					id: 42,
					companyId: "company-a",
					status: "active",
					type: "service",
					taxConfigId: 7,
					salesAccountId: 4700,
				},
			],
			additionalTaxes: [
				{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" },
				{ ...activeVat, id: 9, taxType: "zero_rated", rate: "0" },
			],
		})
		const totals = await service.computeTotals(
			[
				{ ...manualLine, productServiceId: 42, quantity: "1", unitPrice: "1120", taxConfigId: 7 },
				{ ...manualLine, productServiceId: 42, quantity: "1", unitPrice: "500", taxConfigId: 8 },
				{ ...manualLine, productServiceId: 42, quantity: "1", unitPrice: "200", taxConfigId: 9 },
			],
			"company-a",
			false,
			true
		)
		expect(totals).toMatchObject({
			vatableAmount: "1000.00",
			outputVatAmount: "120.00",
			vatExemptAmount: "500.00",
			zeroRatedAmount: "200.00",
			netAmount: "1820.00",
			lines: [
				{ taxConfigId: 7, taxType: "vatable", revenueAmount: "1000.00", vatAmount: "120.00" },
				{ taxConfigId: 8, taxType: "vat_exempt", revenueAmount: "500.00", vatAmount: "0.00" },
				{ taxConfigId: 9, taxType: "zero_rated", revenueAmount: "200.00", vatAmount: "0.00" },
			],
		})
	})
	it("posts mixed manual lines with an exact withholding allocation and balanced ledger amounts", async () => {
		const { service, tx, savedLine, savedLines, updatedRows } = postingFixture(
			"sales_invoice",
			{},
			[],
			{
				additionalTaxes: [
					{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" },
					{ ...activeVat, id: 9, taxType: "zero_rated", rate: "0" },
				],
			}
		)
		Object.assign(savedLine, { quantity: "1", unitPrice: "1120.00" })
		savedLines.push(
			{ ...savedLine, description: "Exempt sale", unitPrice: "500.00", taxConfigId: 8 },
			{ ...savedLine, description: "Zero-rated sale", unitPrice: "200.00", taxConfigId: 9 }
		)
		const withholdingTaxAllocation = { vatable: "9.79", vat_exempt: "2.00", zero_rated: "0.21" }
		Object.assign(await service.getInvoiceRow(5), {
			withholdingTax: "12.00",
			withholdingTaxAllocation,
		})
		await expect(service.post(5)).resolves.toMatchObject({
			status: "posted",
			vatableAmount: "1000.00",
			outputVatAmount: "120.00",
			vatExemptAmount: "500.00",
			zeroRatedAmount: "200.00",
			netAmount: "1820.00",
			balanceDue: "1820.00",
		})
		expect(service.documentArchive.captureInvoice).toHaveBeenCalledWith(
			tx,
			5,
			"invoice_posted",
			undefined,
			expect.any(Array),
			expect.objectContaining({ withholdingTax: "12.00", withholdingTaxAllocation })
		)
		expect(
			updatedRows.filter(row => row.table === salesInvoiceLines).map(row => row.value)
		).toEqual([
			expect.objectContaining({
				taxConfigId: 7,
				taxType: "vatable",
				outputVatAmount: "120.00",
				netAmount: "1120.00",
			}),
			expect.objectContaining({
				taxConfigId: 8,
				taxType: "vat_exempt",
				outputVatAmount: "0.00",
				netAmount: "500.00",
			}),
			expect.objectContaining({
				taxConfigId: 9,
				taxType: "zero_rated",
				outputVatAmount: "0.00",
				netAmount: "200.00",
			}),
		])
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 1100, debit: 1820, credit: 0, memo: expect.any(String) },
					{ primaryAccountId: 4000, debit: 0, credit: 1700, memo: expect.any(String) },
					{ primaryAccountId: 2100, debit: 0, credit: 120, memo: expect.any(String) },
				],
			})
		)
	})
	it.each([
		[{ vatable: "9.99" }, "10.00", "must add up to the total"],
		[{ vat_exempt: "10.00" }, "10.00", "tax classes on this invoice"],
		[{ zero_rated: "10.01" }, "10.01", "each class's sale amount net of VAT and discounts"],
	])(
		"keeps an invoice in draft when its saved allocation is invalid: %j",
		async (allocation, withholdingTax, error) => {
			const { service, tx, savedLine, savedLines } = postingFixture("sales_invoice", {}, [], {
				additionalTaxes: [{ ...activeVat, id: 9, taxType: "zero_rated", rate: "0" }],
			})
			savedLines.push({ ...savedLine, quantity: "1", unitPrice: "10.00", taxConfigId: 9 })
			const row = await service.getInvoiceRow(5)
			Object.assign(row, { invoiceNo: "", withholdingTax, withholdingTaxAllocation: allocation })
			const update = jest.spyOn(tx, "update")
			await expect(service.post(5)).rejects.toThrow(error)
			expect(update).not.toHaveBeenCalled()
			expect(service.documentArchive.captureInvoice).not.toHaveBeenCalled()
		}
	)
	it.each(["NaN", "1,771,113", "Infinity", "two"])(
		"rejects malformed scanned unit price %s",
		async unitPrice => {
			const { service } = fixture()
			await expect(
				service.computeTotals([{ ...manualLine, unitPrice, taxConfigId: 7 }], "company-a")
			).rejects.toThrow("valid unit price")
		}
	)
	it("removes verified original VAT before the statutory discount, and keeps the same amount when posting stored exempt lines", async () => {
		const { service } = fixture({
			additionalTaxes: [{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" }],
		})
		const totals = await service.computeTotals(
			[{ ...manualLine, quantity: "1", taxConfigId: 8, vatExemptionRate: "0.12" }],
			"company-a",
			true
		)
		expect(totals).toMatchObject({
			netAmount: "80.00",
			discountAmount: "32.00",
			outputVatAmount: "0.00",
			statutoryDiscountAmount: "20.00",
			vatExemptAmount: "80.00",
			statutoryDiscountBreakdown: [
				{
					lineNo: 1,
					description: manualLine.description,
					discountRate: "0.20",
					discountBase: "100.00",
					discountAmount: "20.00",
					vatExemptionRate: "0.12",
					vatExemptionAmount: "12.00",
				},
			],
		})
		const posted = await service.computeTotals(totals.lines, "company-a", false)
		expect(posted.netAmount).toBe("80.00")
		await expect(
			service.computeTotals([{ ...manualLine, taxConfigId: 8 }], "company-a", true)
		).rejects.toThrow("verify the original VAT rate")
	})
	it.each(["0.10", "0.12"])(
		"captures the verified original rate %s even when removed VAT rounds identically",
		async rate => {
			const { service } = fixture({
				tax: { rate },
				additionalTaxes: [{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" }],
			})
			const totals = await service.computeTotals(
				[{ ...manualLine, quantity: "1", unitPrice: "0.10", taxConfigId: 7 }],
				"company-a",
				true
			)
			expect(totals.statutoryDiscountBreakdown).toEqual([
				{
					lineNo: 1,
					description: manualLine.description,
					discountRate: "0.20",
					discountBase: "0.09",
					discountAmount: "0.02",
					vatExemptionRate: String(Number(rate)),
					vatExemptionAmount: "0.01",
				},
			])
			expect(totals.netAmount).toBe("0.07")
		}
	)
	it("records no VAT rate for an exclusive statutory sale whose original rate is unknown", async () => {
		const { service } = fixture({
			additionalTaxes: [{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" }],
		})
		const totals = await service.computeTotals(
			[{ ...manualLine, quantity: "1", unitPrice: "100", taxConfigId: 8, vatInclusive: false }],
			"company-a",
			true
		)
		expect(totals.statutoryDiscountBreakdown[0]).toMatchObject({
			discountRate: "0.20",
			discountBase: "100.00",
			discountAmount: "20.00",
			vatExemptionRate: null,
			vatExemptionAmount: "0.00",
		})
	})
	it("records a known zero VAT rate for a NON-VAT statutory sale and leaves ordinary sales unset", async () => {
		const { service } = fixture({
			regime: "non_vat",
			tax: { taxType: "non_vat", rate: "0" },
			additionalTaxes: [{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" }],
		})
		const input = [{ ...manualLine, quantity: "1", unitPrice: "100", taxConfigId: 7 }]
		const statutory = await service.computeTotals(input, "company-a", true)
		expect(statutory.statutoryDiscountBreakdown[0]).toMatchObject({
			discountRate: "0.20",
			discountBase: "100.00",
			discountAmount: "20.00",
			vatExemptionRate: "0",
			vatExemptionAmount: "0.00",
		})
		expect(
			(await service.computeTotals(input, "company-a", false)).statutoryDiscountBreakdown
		).toBeNull()
	})
	it("preserves saved statutory proof and amounts without repricing already-discounted lines", async () => {
		const { service, savedLine, updatedRows } = postingFixture("sales_invoice", {}, [], {
			additionalTaxes: [{ ...activeVat, id: 8, taxType: "vat_exempt", rate: "0" }],
		})
		const proof = [
			{
				lineNo: 1,
				description: manualLine.description,
				discountRate: "0.20",
				discountBase: "100.00",
				discountAmount: "20.00",
				vatExemptionRate: "0.12",
				vatExemptionAmount: "12.00",
			},
		]
		const invoice = await service.getInvoiceRow(5)
		Object.assign(invoice, {
			sellerVatRegistrationType: "vat",
			grossAmount: "112.00",
			discountAmount: "32.00",
			netAmount: "80.00",
			vatableAmount: "0.00",
			vatExemptAmount: "80.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			statutoryDiscountBreakdown: proof,
			scPwdDiscount: "20.00",
			oscaPwdIdNo: "SYNTHETIC-ID",
		})
		Object.assign(savedLine, {
			lineNo: 1,
			grossAmount: "112.00",
			netAmount: "80.00",
			outputVatAmount: "0.00",
			taxType: "vat_exempt",
			quantity: "1",
			unitPrice: "112.00",
			discountAmount: "32.00",
			taxConfigId: 8,
		})
		await expect(service.post(5)).resolves.toMatchObject({
			netAmount: "80.00",
			statutoryDiscountBreakdown: proof,
		})
		expect(
			updatedRows
				.filter(row => row.table === salesInvoices)
				.every(row => !("statutoryDiscountBreakdown" in row.value))
		).toBe(true)
	})
	it("splits automatic Cash Sales withholding into cash and creditable withholding", async () => {
		const { service, tx } = postingFixture("sales_invoice")
		const row = await service.getInvoiceRow(5)
		row.withholdingTax = "2.00"
		row.salesType = "cash"
		service.assertCompany = jest.fn(async () => undefined)
		service.paymentsService = { createWithinTransaction: jest.fn(async () => ({ id: 10 })) }
		await service.post(5, "actor")
		const journal = service.canonicalPosting.postWithinTransaction.mock.calls[0][1]
		const debit = journal.lines.reduce(
			(sum: number, line: { debit: number }) => sum + line.debit,
			0
		)
		const credit = journal.lines.reduce(
			(sum: number, line: { credit: number }) => sum + line.credit,
			0
		)
		expect(debit).toBe(credit)
		expect(debit).toBe(224)
		expect(service.paymentsService.createWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				tenderType: "cash",
				amountTendered: "222.00",
				amountApplied: "222.00",
				withholdingApplied: "2.00",
				referenceNo: "AUTO-CASH-5",
			}),
			"actor",
			{ idempotentReference: true }
		)
	})

	it("issues a Charge Service Invoice with expected withholding while preserving its full receivable", async () => {
		const { service, tx, savedLine, insertedRows } = postingFixture("service_invoice")
		const row = await service.getInvoiceRow(5)
		Object.assign(row, { withholdingTax: "1540.00", invoiceNo: "000293" })
		Object.assign(savedLine, {
			unit: "service",
			description: "FREIGHT",
			quantity: "1",
			unitPrice: "86240.00",
		})
		service.paymentsService = { createWithinTransaction: jest.fn() }
		await expect(service.post(5)).resolves.toMatchObject({
			status: "posted",
			netAmount: "86240.00",
			outputVatAmount: "9240.00",
			amountPaid: "0.00",
			balanceDue: "86240.00",
			withholdingTax: "1540.00",
		})
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 1100, debit: 86240, credit: 0, memo: expect.any(String) },
					{ primaryAccountId: 4010, debit: 0, credit: 77000, memo: expect.any(String) },
					{ primaryAccountId: 2100, debit: 0, credit: 9240, memo: expect.any(String) },
				],
			})
		)
		expect(insertedRows).toEqual([
			{
				table: looseleafSourceDocuments,
				value: expect.objectContaining({ journalKind: "sales_book", grossAmount: "86240.00" }),
			},
			{
				table: auditLogs,
				value: expect.objectContaining({ action: "post", module: "sales-invoice" }),
			},
		])
		expect(service.paymentsService.createWithinTransaction).not.toHaveBeenCalled()
		const [publicInvoice] = await service.hydrateInvoices([row])
		expect(publicInvoice).toMatchObject({
			totalAmountDue: "84700.00",
			withholdingTax: "1540.00",
			balanceDue: "86240.00",
			paymentStatus: "unpaid",
			payments: [],
		})
	})

	it("revalidates withholding against recalculated income even when stored invoice totals are larger", async () => {
		const { service, tx } = postingFixture("service_invoice")
		const row = await service.getInvoiceRow(5)
		Object.assign(row, {
			withholdingTax: "200.01",
			netAmount: "1120.00",
			outputVatAmount: "120.00",
		})
		row.invoiceNo = "" // No series number may be allocated for invalid withholding.
		const update = jest.spyOn(tx, "update")
		const insert = jest.spyOn(tx, "insert")
		await expect(service.post(5)).rejects.toThrow(
			"Withholding tax cannot exceed the invoice amount net of VAT and discounts."
		)
		expect(update).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
		expect(expectOnlyInvoiceReads(tx)).toHaveLength(2)
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it.each(["-1.00", "NaN", "Infinity", "1,540.00", "1.001"])(
		"rejects invalid legacy withholding %s before allocating or writing",
		async withholdingTax => {
			const { service, tx } = postingFixture("service_invoice")
			const row = await service.getInvoiceRow(5)
			Object.assign(row, { withholdingTax, invoiceNo: "" })
			const update = jest.spyOn(tx, "update")
			const insert = jest.spyOn(tx, "insert")
			await expect(service.post(5)).rejects.toThrow("valid nonnegative withholding-tax amount")
			expect(update).not.toHaveBeenCalled()
			expect(insert).not.toHaveBeenCalled()
			expect(expectOnlyInvoiceReads(tx)).toHaveLength(2)
			expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		}
	)

	it.each([
		[true, "224.00", "200.00", "24.00"],
		[false, "250.88", "224.00", "26.88"],
	])(
		"calculates active company VAT on a manual line (inclusive: %s)",
		async (vatInclusive, netAmount, vatableAmount, outputVatAmount) => {
			const { service } = fixture()
			const totals = await service.computeTotals(
				[{ ...manualLine, taxConfigId: 7, vatInclusive }],
				"company-a"
			)
			expect(totals).toMatchObject({ netAmount, vatableAmount, outputVatAmount })
			expect(totals.lines[0]).toMatchObject({
				taxConfigId: 7,
				revenueAmount: vatableAmount,
				outputVatAmount,
			})
		}
	)

	it.each([{ companyId: "company-b" }, { isActive: false }])(
		"rejects an unavailable manual-line tax: %j",
		async tax => {
			const { service } = fixture({ tax })
			await expect(
				service.computeTotals([{ ...manualLine, taxConfigId: 7 }], "company-a")
			).rejects.toThrow("Tax configuration 7 is inactive or unavailable.")
		}
	)

	it("rejects a missing manual-line tax", async () => {
		const { service } = fixture()
		await expect(
			service.computeTotals([{ ...manualLine, taxConfigId: 99 }], "company-a")
		).rejects.toThrow("Tax configuration 99 not found.")
	})

	it.each([
		["sales_invoice", 4000],
		["service_invoice", 4010],
		["commercial_invoice", 4000],
		["invoice", 4000],
	])("posts a manual %s to revenue account %s", async (documentType, accountId) => {
		const { service, tx } = postingFixture(documentType)
		await service.post(5)
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 1100, debit: 224, credit: 0, memo: expect.any(String) },
					{ primaryAccountId: accountId, debit: 0, credit: 200, memo: expect.any(String) },
					{ primaryAccountId: 2100, debit: 0, credit: 24, memo: expect.any(String) },
				],
			})
		)
	})

	it.each([
		{ companyMarkedComplete: true, checklistComplete: false },
		{
			companyProfile: true,
			chartOfAccounts: true,
			taxConfiguration: true,
			documentSeries: true,
			openingTrialBalance: true,
			productsServices: true,
			customers: true,
			usersRoles: true,
			checklistComplete: false,
		},
	])("posts an already configured company with a stale setup checklist: %j", async setup => {
		const { service } = postingFixture("sales_invoice", setup)
		await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
	})

	it("posts a manual service invoice without requiring unrelated catalog or administrator setup", async () => {
		const { service } = postingFixture("service_invoice", postingRequirements)
		await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				lines: expect.arrayContaining([
					{ primaryAccountId: 4010, debit: 0, credit: 200, memo: expect.any(String) },
				]),
			})
		)
	})

	it("posts an already numbered service invoice after its final serial has been reserved", async () => {
		const { service, tx } = postingFixture("service_invoice", postingRequirements, [
			{ id: 10, nextNo: "6", endNo: "5", isActive: true },
		])
		await expect(service.post(5)).resolves.toMatchObject({
			status: "posted",
			invoiceNo: "000005",
		})
		expect(expectOnlyInvoiceReads(tx)).toHaveLength(2)
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
	})

	it.each([
		["missing", [], "No active Service Invoice series is configured."],
		[
			"exhausted",
			[{ id: 10, nextNo: "6", endNo: "5", isActive: true }],
			"Service Invoice series is exhausted.",
		],
	])(
		"blocks an unnumbered service invoice when its series is %s",
		async (_label, series, message) => {
			const { service, tx } = postingFixture(
				"service_invoice",
				postingRequirements,
				series as Record<string, unknown>[]
			)
			const invoice = await service.getInvoiceRow(5)
			invoice.invoiceNo = ""
			const insert = jest.spyOn(tx, "insert")
			const update = jest.spyOn(tx, "update")
			await expect(service.post(5)).rejects.toThrow(String(message))
			expect(invoice).toMatchObject({ status: "draft", invoiceNo: "" })
			// Two reads of the saved invoice, then the one series lookup that blocks posting.
			expect(tx.execute).toHaveBeenCalledTimes(3)
			const seriesLookup = tx.execute.mock.calls.pop() as unknown as [
				Parameters<PgDialect["sqlToQuery"]>[0],
			]
			expect(new PgDialect().sqlToQuery(seriesLookup[0]).sql).toContain("FROM document_series")
			expectOnlyInvoiceReads(tx)
			expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
			expect(insert).not.toHaveBeenCalled()
			expect(update).not.toHaveBeenCalled()
		}
	)

	it.each(["companyProfile", "chartOfAccounts", "taxConfiguration", "openingTrialBalance"])(
		"posts a valid mapped service invoice independently of its %s onboarding flag",
		async key => {
			const { service } = postingFixture("service_invoice", {
				...postingRequirements,
				[key]: false,
			})
			await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
			expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
			expect(service.db.execute).not.toHaveBeenCalled()
		}
	)

	it("keeps a VAT service invoice in draft instead of silently treating an unconfigured line as exempt", async () => {
		const { service, tx, savedLine } = postingFixture("service_invoice", {
			checklistComplete: false,
		})
		savedLine.taxConfigId = null as any
		const invoice = await service.getInvoiceRow(5)
		invoice.invoiceNo = ""
		const insert = jest.spyOn(tx, "insert")
		const update = jest.spyOn(tx, "update")
		await expect(service.post(5)).rejects.toThrow(
			"Posting blocked: select an active company tax treatment for line 1 before posting."
		)
		expect(invoice).toMatchObject({ status: "draft", invoiceNo: "" })
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(service.getPostingAccountId).not.toHaveBeenCalled()
		// The paper-recovery boundary reads stored identity before validating tax.
		expect(tx.execute).toHaveBeenCalledTimes(1)
		const identityCalls = tx.execute.mock.calls as unknown as [
			Parameters<PgDialect["sqlToQuery"]>[0],
		][]
		const identityRead = new PgDialect().sqlToQuery(identityCalls[0]![0])
		expect(identityRead.sql).toContain("SELECT to_jsonb(invoice)")
		expect(identityRead.sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i)
		expect(insert).not.toHaveBeenCalled()
		expect(update).not.toHaveBeenCalled()
	})
	it("requires an explicit tax treatment on a catalog service even when its revenue mapping is active", async () => {
		const { service, savedLine, tx } = postingFixture("service_invoice", {}, [], {
			products: [
				{
					id: 42,
					companyId: "company-a",
					status: "active",
					type: "service",
					salesAccountId: 4700,
					taxConfigId: null,
				},
			],
		})
		savedLine.productServiceId = 42 as any
		savedLine.taxConfigId = null as any
		const update = jest.spyOn(tx, "update")
		await expect(service.post(5)).rejects.toThrow(
			"select an active company tax treatment for line 1"
		)
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(update).not.toHaveBeenCalled()
	})
	it("preserves the NON-VAT-specific treatment warning when the invoice has no selected rule", async () => {
		const { service, savedLine, tx } = postingFixture("service_invoice", {}, [], {
			regime: "non_vat",
		})
		savedLine.taxConfigId = null as any
		const update = jest.spyOn(tx, "update")
		await expect(service.post(5)).rejects.toThrow(
			"NON-VAT businesses must select a Non-VAT, exempt, or out-of-scope sales treatment."
		)
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(update).not.toHaveBeenCalled()
	})

	it("posts a valid service invoice without applying a missing or Draft opening entry", async () => {
		const { service, insertedRows } = postingFixture("service_invoice", {
			companyProfile: true,
			chartOfAccounts: false,
			taxConfiguration: false,
			openingTrialBalance: false,
			checklistComplete: false,
		})
		await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
		expect(service.db.execute).not.toHaveBeenCalled()
		expect(insertedRows.map(row => row.table)).toEqual([looseleafSourceDocuments, auditLogs])
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				lines: [
					{ primaryAccountId: 1100, debit: 224, credit: 0, memo: expect.any(String) },
					{ primaryAccountId: 4010, debit: 0, credit: 200, memo: expect.any(String) },
					{ primaryAccountId: 2100, debit: 0, credit: 24, memo: expect.any(String) },
				],
			})
		)
	})

	it("rejects an explicitly archived receivable account without changing an already-numbered draft", async () => {
		const { service, tx } = postingFixture("service_invoice", { checklistComplete: false })
		const originalSelect = tx.select
		const where = jest.fn()
		const accountQuery: any = {
			from: () => accountQuery,
			where: (condition: unknown) => {
				where(condition)
				return accountQuery
			},
			limit: async () => [
				{
					id: 1100,
					companyId: "company-a",
					accountCode: "1100",
					isActive: false,
					isPostingAccount: true,
					status: "archived",
				},
			],
		}
		tx.select = (selection: any) =>
			selection?.accountCode ? accountQuery : originalSelect(selection)
		service.getPostingAccountId = (
			SalesInvoiceOfficialReceiptService.prototype as any
		).getPostingAccountId.bind(service)
		const invoice = await service.getInvoiceRow(5)
		const insert = jest.spyOn(tx, "insert")
		const update = jest.spyOn(tx, "update")
		await expect(service.post(5)).rejects.toThrow(
			"account 1100 must be an active company posting account"
		)
		const accountFilter = new PgDialect().sqlToQuery(where.mock.calls[0]![0])
		expect(accountFilter.params).toEqual(["company-a", "1100"])
		expect(invoice).toMatchObject({ status: "draft", invoiceNo: "000005" })
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(expectOnlyInvoiceReads(tx)).toHaveLength(2)
		expect(insert).not.toHaveBeenCalled()
		expect(update).not.toHaveBeenCalled()
	})

	it("reads posting company, customer, catalog, and VAT mappings through the source transaction", async () => {
		const { service, tx, savedLine } = postingFixture("service_invoice", {}, [], {
			products: [
				{
					id: 42,
					companyId: "company-a",
					status: "active",
					type: "service",
					salesAccountId: 4700,
					taxConfigId: 7,
				},
			],
		})
		savedLine.productServiceId = 42 as any
		service.getCompany = (SalesInvoiceOfficialReceiptService.prototype as any).getCompany.bind(
			service
		)
		service.getCustomer = (SalesInvoiceOfficialReceiptService.prototype as any).getCustomer.bind(
			service
		)
		service.db.select = jest.fn(() => {
			throw new Error("Posting must not borrow another pool connection")
		})
		await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
		expect(service.db.select).not.toHaveBeenCalled()
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({
				lines: expect.arrayContaining([
					expect.objectContaining({ primaryAccountId: 4700, credit: 200 }),
					expect.objectContaining({ primaryAccountId: 2100, credit: 24 }),
				]),
			})
		)
	})

	it("still blocks a configured company when the customer is blocked", async () => {
		const { service } = postingFixture("sales_invoice", { companyMarkedComplete: true })
		service.getCustomer.mockResolvedValue({ companyId: "company-a", arStatus: "blocked" })
		await expect(service.post(5)).rejects.toThrow("Posting blocked: customer is blocked.")
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})

	it("posts valid invoices without a blanket company-profile completion gate", async () => {
		const { service } = postingFixture("sales_invoice", { companyMarkedComplete: false })
		jest.mocked(requireLiveCompanyProfile).mockClear()
		await expect(service.post(5)).resolves.toMatchObject({ status: "posted" })
		expect(requireLiveCompanyProfile).not.toHaveBeenCalled()
		expect(service.canonicalPosting.postWithinTransaction).toHaveBeenCalledTimes(1)
	})

	it("still requires a customer after setup is complete", async () => {
		const { service } = postingFixture("sales_invoice", { companyMarkedComplete: true })
		service.getCustomer.mockResolvedValue(null)
		await expect(service.post(5)).rejects.toThrow("Posting blocked: customer is required.")
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
	})
	it("rejects a customer moved outside the invoice company before any posting writes", async () => {
		const { service, tx } = postingFixture("service_invoice")
		service.getCustomer.mockResolvedValue({ companyId: "other-company", arStatus: "good_standing" })
		const update = jest.spyOn(tx, "update")
		const insert = jest.spyOn(tx, "insert")
		await expect(service.post(5)).rejects.toThrow(
			"Posting blocked: customer does not belong to this company."
		)
		expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
		expect(update).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
	})

	it.each([
		["sales_invoice", 4000],
		["service_invoice", 4010],
	])(
		"keeps catalog account mappings alongside manual %s revenue",
		async (documentType, defaultAccountId) => {
			const { service } = fixture({
				products: [
					{
						id: 42,
						companyId: "company-a",
						status: "active",
						type: "product",
						name: "Catalog item",
						salesAccountId: 4700,
						inventoryAccountId: 1200,
						cogsAccountId: 5000,
						cost: "25.00",
						taxConfigId: 7,
					},
				],
			})
			const totals = await service.computeTotals(
				[
					{ ...manualLine, taxConfigId: 7 },
					{ productServiceId: 42, quantity: "1", unitPrice: "56.00" },
				],
				"company-a",
				false,
				true
			)
			expect(await service.buildPostingAggregates("company-a", totals, documentType)).toEqual([
				{ accountId: 1100, debit: 280, credit: 0 },
				{ accountId: defaultAccountId, debit: 0, credit: 200 },
				{ accountId: 2100, debit: 0, credit: 30 },
				{ accountId: 4700, debit: 0, credit: 50 },
				{ accountId: 5000, debit: 25, credit: 0 },
				{ accountId: 1200, debit: 0, credit: 25 },
			])
		}
	)
})

describe("NON-VAT invoice totals", () => {
	it.each([true, false])(
		"keeps 1,120 as selling price and revenue regardless of legacy VAT basis %s",
		async vatInclusive => {
			const { service } = fixture({
				regime: "non_vat",
				tax: { taxType: "non_vat", rate: "0", outputVatAccountId: null },
			})
			const totals = await service.computeTotals(
				[{ ...manualLine, quantity: "1", unitPrice: "1120.00", taxConfigId: 7, vatInclusive }],
				"company-a"
			)
			expect(totals).toMatchObject({
				sellerVatRegistrationType: "non_vat",
				netAmount: "1120.00",
				outputVatAmount: "0.00",
				vatableAmount: "0.00",
			})
			expect(totals.lines[0]).toMatchObject({
				vatInclusive: false,
				taxType: "non_vat",
				revenueAmount: "1120.00",
				vatAmount: "0.00",
			})
		}
	)
	it.each(["vatable", "zero_rated"])(
		"rejects %s when NON-VAT registration is authoritative",
		async taxType => {
			const { service } = fixture({ regime: "non_vat", tax: { taxType, rate: "0" } })
			await expect(
				service.computeTotals([{ ...manualLine, taxConfigId: 7 }], "company-a")
			).rejects.toThrow("NON-VAT businesses must select")
		}
	)
	it("rejects an unclassified NON-VAT sale", async () => {
		const { service } = fixture({ regime: "non_vat" })
		await expect(service.computeTotals([manualLine], "company-a")).rejects.toThrow(
			"NON-VAT businesses must select"
		)
	})
	it("rejects an additional VAT charge and a nonzero Non-VAT rate", async () => {
		const { service } = fixture({ regime: "non_vat", tax: { taxType: "non_vat", rate: "0.03" } })
		await expect(
			service.computeTotals([{ ...manualLine, taxConfigId: 7 }], "company-a")
		).rejects.toThrow("NON-VAT businesses must select")
		await expect(
			service.computeTotals([{ ...manualLine, taxConfigId: 7 }], "company-a", false, false, "12.00")
		).rejects.toThrow("cannot add VAT")
	})
})

it("persists the posted line tax snapshot and amounts together with recalculated invoice totals", async () => {
	const { service, tx } = postingFixture("sales_invoice")
	const writtenLines: Record<string, unknown>[] = []
	const originalUpdate = tx.update
	jest.spyOn(tx, "update").mockImplementation(table => {
		const update = originalUpdate(table)
		return {
			set(values: Record<string, unknown>) {
				if (table === salesInvoiceLines) writtenLines.push(values)
				return update.set(values)
			},
		}
	})
	await service.post(5)
	expect(writtenLines).toEqual([
		expect.objectContaining({
			taxConfigId: 7,
			taxType: "vatable",
			vatInclusive: true,
			grossAmount: "224.00",
			discountAmount: "0.00",
			outputVatAmount: "24.00",
			netAmount: "224.00",
		}),
	])
	expect(await service.getInvoiceRow(5)).toMatchObject({
		sellerVatRegistrationType: "vat",
		netAmount: "224.00",
		outputVatAmount: "24.00",
	})
})

it("posts a legacy exempt draft by recovering its missing tax link without changing saved amounts", async () => {
	const { service, savedLine, tx } = postingFixture("sales_invoice", {}, [], {
		tax: { taxType: "vat_exempt", rate: "0", outputVatAccountId: null },
	})
	Object.assign(savedLine, { taxConfigId: null, taxType: null, outputVatAmount: "0.00" })
	Object.assign(await service.getInvoiceRow(5), {
		sellerVatRegistrationType: "vat",
		netAmount: "224.00",
		vatExemptAmount: "224.00",
		vatableAmount: "0.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "0.00",
	})
	const lineWrites: any[] = []
	const update = tx.update
	jest.spyOn(tx, "update").mockImplementation(table => ({
		set(values: any) {
			if (table === salesInvoiceLines) lineWrites.push(values)
			return update(table).set(values)
		},
	}))
	await expect(service.post(5)).resolves.toMatchObject({
		status: "posted",
		netAmount: "224.00",
		outputVatAmount: "0.00",
	})
	expect(lineWrites).toEqual([
		expect.objectContaining({ taxConfigId: 7, taxType: "vat_exempt", netAmount: "224.00" }),
	])
})

it("keeps a legacy draft unposted if restoring its tax link would change the saved amount", async () => {
	const { service, savedLine, tx } = postingFixture("sales_invoice", {}, [], {
		tax: { taxType: "vat_exempt", rate: "0", outputVatAccountId: null },
	})
	Object.assign(savedLine, { taxConfigId: null, taxType: null, outputVatAmount: "0.00" })
	Object.assign(await service.getInvoiceRow(5), {
		sellerVatRegistrationType: "vat",
		netAmount: "223.00",
		vatExemptAmount: "223.00",
		vatableAmount: "0.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "0.00",
	})
	const update = jest.spyOn(tx, "update")
	await expect(service.post(5)).rejects.toThrow("would change this invoice's saved amounts")
	expect(update).not.toHaveBeenCalled()
	expect(service.canonicalPosting.postWithinTransaction).not.toHaveBeenCalled()
})

describe("reviewed per-item statutory benefits", () => {
	const exempt = { ...activeVat, id: 8, taxType: "vat_exempt", rate: "0", outputVatAccountId: null }
	const product = (id: number, codes: string[] | null, overrides = {}) => ({
		id,
		companyId: "company-a",
		status: "active",
		type: "product",
		cost: "0",
		discountable: false,
		statutoryDiscountClassification:
			codes === null
				? null
				: {
						version: 1,
						categoryCodes: codes,
						evidence: "Reviewed synthetic covered item",
						reviewedById: "catalog-reviewer",
						reviewedAt: "2026-11-28T00:00:00Z",
					},
		...overrides,
	})
	const line = (id?: number, overrides = {}) => ({
		productServiceId: id,
		description: "Synthetic catalog sale",
		quantity: "1",
		unitPrice: "1120.00",
		taxConfigId: 7,
		vatInclusive: true,
		...overrides,
	})
	const context = (type = "pwd", overrides = {}) => ({
		beneficiaryType: type,
		beneficiaryIdNo: "SYNTHETIC-ID",
		transactionDate: "2026-11-28",
		verification: {
			identityVerified: true,
			personalUseVerified: true,
			evidenceReference: "Synthetic reviewed documents",
			scPwd20DocumentsVerified: true,
			verifiedById: "invoice-reviewer",
			verifiedAt: "2026-11-28T00:00:00Z",
			policyVersion: "2026-11-28",
			...overrides,
		},
	})
	function calculate(
		products: any[],
		lines: any[],
		verified = context(),
		regime: "vat" | "non_vat" = "vat"
	) {
		const { service } = fixture({ products, additionalTaxes: [exempt], regime })
		return service.computeTotals(lines, "company-a", false, false, undefined, service.db, verified)
	}
	// SET-8 AC4: an archived item is never sellable, even if a stale picker sent it.
	it("refuses an archived catalog item on an invoice line", async () => {
		await expect(calculate([product(1, [], { status: "archived" })], [line(1)])).rejects.toThrow(
			"Product/service 1 is not active."
		)
	})

	it("applies 20%, 5% and ordinary treatment independently without a commercial flag veto", async () => {
		const result = await calculate(
			[product(1, ["sc_pwd_20"]), product(2, []), product(3, ["bnpc_general_5"])],
			[line(1), line(2), line(3)],
			context("pwd", {
				bnpc: {
					bookletVerified: true,
					requirementsVerified: true,
					remainingWeeklyAmount: "2500.00",
				},
			})
		)
		expect(result).toMatchObject({
			grossAmount: "3360.00",
			discountAmount: "376.00",
			vatableAmount: "1950.00",
			outputVatAmount: "234.00",
			vatExemptAmount: "800.00",
			netAmount: "2984.00",
		})
		expect(result.lines.map((row: any) => [row.taxType, row.taxConfigId, row.netAmount])).toEqual([
			["vat_exempt", 8, "800.00"],
			["vatable", 7, "1120.00"],
			["vatable", 7, "1064.00"],
		])
		expect(result.statutoryDiscountBreakdown).toEqual([
			expect.objectContaining({
				lineNo: 1,
				policyCode: "sc_pwd_20",
				discountRate: "0.2",
				discountBase: "1000.00",
				discountAmount: "200.00",
				vatExemptionAmount: "120.00",
			}),
			expect.objectContaining({
				lineNo: 3,
				policyCode: "bnpc_general_5",
				discountRate: "0.05",
				discountBase: "1120.00",
				discountAmount: "56.00",
				vatExemptionAmount: "0.00",
				capEligibleAmount: "1120.00",
			}),
		])
	})
	it.each([
		[
			"national_athlete_coach",
			"naac_20",
			{ naac: { bookletVerified: true } },
			"920.00",
			"120.00",
			"vatable",
		],
		[
			"solo_parent",
			"solo_parent_child_goods_10",
			{
				soloParent: {
					annualIncome: "200000.00",
					childBirthDate: "2023-01-01",
					bookletVerified: true,
				},
			},
			"900.00",
			"0.00",
			"vat_exempt",
		],
		[
			"medal_of_valor_awardee",
			"mov_20",
			{ mov: { entitlementVerified: true } },
			"896.00",
			"96.00",
			"vatable",
		],
	])(
		"retains the programme-specific VAT treatment for %s",
		async (type, code, details, total, vat, taxType) => {
			const result = await calculate(
				[product(1, [String(code)])],
				[line(1)],
				context(String(type), details)
			)
			expect(result).toMatchObject({ netAmount: total, outputVatAmount: vat })
			expect(result.lines[0].taxType).toBe(taxType)
			expect(result.statutoryDiscountBreakdown[0]).toMatchObject({
				policyCode: code,
				beneficiaryType: type,
			})
		}
	)
	it("does not infer eligibility for manual, unknown, excluded or another programme's items", async () => {
		const result = await calculate(
			[product(1, null), product(2, ["sc_pwd_20"]), product(3, ["naac_20"])],
			[line(), line(1), line(2, { excludeFromStatutoryBenefit: true }), line(3)]
		)
		expect(result).toMatchObject({
			netAmount: "4480.00",
			outputVatAmount: "480.00",
			statutoryDiscountBreakdown: [],
		})
		expect(result.lines[2].excludeFromStatutoryBenefit).toBe(true)
	})
	it("rejects missing evidence and cross-company catalog products", async () => {
		await expect(
			calculate([product(1, ["sc_pwd_20"])], [line(1)], context("pwd", { identityVerified: false }))
		).rejects.toThrow("Verify beneficiary identity")
		await expect(
			calculate([product(1, ["sc_pwd_20"], { companyId: "company-b" })], [line(1)])
		).rejects.toThrow("does not belong to this company")
	})
	it("chooses a higher regular promotion without consuming the BNPC allowance", async () => {
		const result = await calculate(
			[product(1, ["bnpc_general_5"])],
			[line(1, { discountAmount: "100.00" }), line(1)],
			context("pwd", {
				bnpc: {
					bookletVerified: true,
					requirementsVerified: true,
					remainingWeeklyAmount: "1120.00",
				},
			})
		)
		expect(result.lines.map((row: any) => row.netAmount)).toEqual(["1020.00", "1064.00"])
		expect(result.statutoryDiscountBreakdown).toEqual([
			expect.objectContaining({ lineNo: 2, capEligibleAmount: "1120.00", discountAmount: "56.00" }),
		])
	})
	it.each(["senior_citizen", "pwd"])(
		"keeps a qualified %s sale exempt when its higher regular promotion is selected",
		async type => {
			const result = await calculate(
				[product(1, ["sc_pwd_20"])],
				[line(1, { discountAmount: "560.00" })],
				context(type)
			)
			expect(result).toMatchObject({
				netAmount: "500.00",
				outputVatAmount: "0.00",
				statutoryDiscountAmount: "500.00",
				vatExemptAmount: "500.00",
			})
			expect(result.lines[0]).toMatchObject({
				taxType: "vat_exempt",
				taxConfigId: 8,
				discountAmount: "620.00",
			})
			expect(result.statutoryDiscountBreakdown).toEqual([
				expect.objectContaining({
					discountRate: null,
					discountSource: "regular_promotion",
					statutoryDiscountRate: "0.2",
					originalDiscountAmount: "560.00",
					discountAmount: "500.00",
					vatExemptionAmount: "120.00",
					policyCode: "sc_pwd_20",
					beneficiaryType: type,
				}),
			])
		}
	)
	it("reserves actual rounded BNPC discounts independently from the remaining purchase allowance", async () => {
		const result = await calculate(
			[product(1, ["bnpc_general_5"])],
			[line(1, { unitPrice: "0.10" }), line(1, { unitPrice: "0.10" })],
			context("pwd", {
				bnpc: {
					bookletVerified: true,
					requirementsVerified: true,
					remainingWeeklyAmount: "1000.00",
					remainingWeeklyDiscountAmount: "0.01",
				},
			})
		)
		expect(result.lines.map((row: any) => row.netAmount)).toEqual(["0.09", "0.10"])
		expect(result.statutoryDiscountAmount).toBe("0.01")
		expect(result.statutoryDiscountBreakdown).toEqual([
			expect.objectContaining({
				lineNo: 1,
				policyCode: "bnpc_general_5",
				capEligibleAmount: "0.10",
				discountAmount: "0.01",
			}),
		])
	})
	it("preserves saved NON-VAT treatment when a reviewed statutory discount applies", async () => {
		const { service } = fixture({
			products: [product(1, ["sc_pwd_20"])],
			tax: { taxType: "non_vat", rate: "0" },
			additionalTaxes: [exempt],
			regime: "non_vat",
		})
		const result = await service.computeTotals(
			[line(1)],
			"company-a",
			false,
			false,
			undefined,
			service.db,
			context()
		)
		expect(result).toMatchObject({
			netAmount: "896.00",
			outputVatAmount: "0.00",
			sellerVatRegistrationType: "non_vat",
		})
		expect(result.lines[0]).toMatchObject({
			taxType: "non_vat",
			taxConfigId: 7,
			vatInclusive: false,
		})
		expect(result.statutoryDiscountBreakdown[0]).toMatchObject({
			vatExemptionRate: "0",
			vatExemptionAmount: "0.00",
		})
	})
	it.each([true, false])(
		"posts saved NAAC amounts and VAT basis after catalog changes (inclusive=%s)",
		async inclusive => {
			const saved = await calculate(
				[product(1, ["naac_20"])],
				[line(1, { vatInclusive: inclusive, unitPrice: inclusive ? "1120.00" : "1000.00" })],
				context("national_athlete_coach", { naac: { bookletVerified: true } })
			)
			const { service, savedLine, updatedRows } = postingFixture("sales_invoice", {}, [], {
				products: [product(1, [], { status: "archived" })],
				tax: { rate: "0.18", taxType: "vat_exempt" },
			})
			const invoice = await service.getInvoiceRow(5)
			Object.assign(invoice, saved, {
				scPwdDiscount: saved.statutoryDiscountAmount,
				withholdingTax: "20.00",
			})
			Object.assign(savedLine, saved.lines[0], { outputVatAmount: saved.lines[0].vatAmount })
			const recompute = jest.spyOn(service, "computeTotals")
			await expect(service.post(5)).resolves.toMatchObject({
				netAmount: "920.00",
				outputVatAmount: "120.00",
				vatableAmount: "1000.00",
				statutoryDiscountBreakdown: saved.statutoryDiscountBreakdown,
			})
			expect(recompute).not.toHaveBeenCalled()
			const entry = service.canonicalPosting.postWithinTransaction.mock.calls[0][1]
			expect(entry.lines).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ primaryAccountId: 1100, debit: 920, credit: 0 }),
					expect.objectContaining({ primaryAccountId: 4000, debit: 0, credit: 800 }),
					expect.objectContaining({ primaryAccountId: 2100, debit: 0, credit: 120 }),
				])
			)
			expect(
				updatedRows
					.filter(row => row.table === salesInvoices)
					.every(
						row =>
							!("statutoryDiscountBreakdown" in row.value) &&
							!("statutoryBenefitVerification" in row.value)
					)
			).toBe(true)
		}
	)
})
