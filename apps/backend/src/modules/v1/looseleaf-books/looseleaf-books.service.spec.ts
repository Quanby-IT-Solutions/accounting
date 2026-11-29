import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	LOOSELEAF_BOOK_DEFINITIONS,
	projectLooseleafDocument,
	projectLooseleafSalesSnapshot,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"

import { LooseleafBooksService } from "./looseleaf-books.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection"
	)
)

function query(rows: unknown[] = []) {
	const result: any = {
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const key of ["from", "where", "leftJoin", "innerJoin", "orderBy", "limit", "returning"])
		result[key] = jest.fn().mockReturnValue(result)
	return result
}

const company = {
	id: "company-a",
	legalName: "Test company",
	tin: "000",
	businessAddress: "Test address",
}
const record = {
	id: 7,
	companyId: company.id,
	branchId: null,
	documentType: "sale",
	journalKind: "sales_book",
	documentDate: new Date("2026-10-16T16:00:00Z"),
	partyTin: null,
	partyName: "Customer",
	partyAddress: null,
	invoiceNo: "SI-7",
	referenceNo: "REF-7",
	sourceModule: null,
	sourceRecordId: null,
	postingStatus: "posted",
	canonicalJournalEntryId: null,
	reversalOfId: null,
	description: "Test sale",
	taxTreatment: "vatable",
	grossAmount: "1120.00",
	vatRate: "0.12",
	createdById: "actor",
	createdAt: new Date(),
	updatedAt: new Date(),
}
const snapshot = {
	vatableAmount: "1000.00",
	outputVatAmount: "120.00",
	vatExemptAmount: "500.00",
	zeroRatedAmount: "200.00",
}

function fixture(rows: unknown[] = []) {
	const selections = [query([{ companyId: company.id }]), query([company]), query(rows)]
	const select = jest.fn(() => query([]))
	selections.forEach(item => select.mockReturnValueOnce(item))
	const updateQuery = query([])
	const values = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([record]) })
	const db = {
		select,
		update: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue(updateQuery) }),
		delete: jest.fn().mockReturnValue(updateQuery),
		insert: jest.fn().mockReturnValue({ values }),
	}
	jest.mocked(createDBClient).mockReturnValue(db as any)
	return { service: new LooseleafBooksService(), db, selections, updateQuery, values }
}

describe("looseleaf source register integrity", () => {
	it("keeps historical Philippine midnight inside a single-day list and preserves its displayed source date", async () => {
		const historical = { ...record, documentDate: new Date("2024-12-31T16:00:00.000Z") }
		const { service, selections } = fixture([{ document: historical, invoice: null }])
		const result = await service.list({ dateFrom: "2025-01-01", dateTo: "2025-01-01" }, "actor")
		expect(result.records[0]?.documentDate).toBe("2025-01-01")
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		const parameters = filter.params.map(value =>
			value instanceof Date ? value.toISOString() : String(value)
		)
		expect(parameters).toEqual(
			expect.arrayContaining(["2024-12-31T16:00:00.000Z", "2025-01-01T15:59:59.999Z"])
		)
	})
	it("uses the actor's company and posted/reversal movements instead of the first company", async () => {
		const { service, selections } = fixture([{ document: record, invoice: null }])
		const result = await service.list({}, "actor")
		expect(result.company.id).toBe(company.id)
		expect(result.records[0]?.documentDate).toBe("2026-10-17")
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([company.id, "posted", "reversed"]))
		expect(filter.params).not.toContain("unposted")
	})

	it("rejects a requested company outside the authenticated workspace", async () => {
		const { service, db } = fixture()
		await expect(service.list({ companyId: "company-b" }, "actor")).rejects.toThrow(
			ForbiddenException
		)
		expect(db.select).toHaveBeenCalledTimes(1)
	})

	it("scopes direct record lookup to the actor company", async () => {
		const { service, selections } = fixture()
		await expect(service.get(7, "actor")).rejects.toThrow(NotFoundException)
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([company.id, 7]))
	})

	it.each(["sales_book", "cash_receipts", "purchases_book", "cash_disbursements"] as const)(
		"rejects direct %s creation without a canonical posting",
		async journalKind => {
			const { service, db } = fixture()
			await expect(
				service.create(
					{
						documentType:
							journalKind === "sales_book" || journalKind === "cash_receipts" ? "sale" : "purchase",
						journalKind,
						documentDate: "2026-11-09",
						partyName: "Customer",
						invoiceNo: "SI-7",
						referenceNo: "REF-7",
						description: "Test",
						taxTreatment: "tax_exempt",
						grossAmount: "100",
						vatRate: "0",
					},
					"actor"
				)
			).rejects.toThrow(/original sales invoice/)
			expect(db.insert).not.toHaveBeenCalled()
		}
	)

	it.each(["sales_book", "cash_receipts", "purchases_book", "cash_disbursements"] as const)(
		"reloads %s account IDs and names from company COA through canonical ledger lines",
		async journalKind => {
			const { service, db } = fixture([
				{ document: { ...record, journalKind, canonicalJournalEntryId: 23 }, invoice: null },
			])
			const accountsQuery = query([
				{
					entryId: 23,
					accountId: 901,
					accountCode: "CUSTOM-01",
					accountName: "Company cash",
					debitAmount: "100.00",
					creditAmount: "0.00",
				},
			])
			db.select.mockReturnValueOnce(accountsQuery)
			const result = await service.list({ journalKind }, "actor")
			expect(result.records[0]?.postedAccounts[0]).toEqual({
				accountId: 901,
				accountCode: "CUSTOM-01",
				accountName: "Company cash",
				debitAmount: "100.00",
				creditAmount: "0.00",
			})
			const filter = new PgDialect().sqlToQuery(accountsQuery.where.mock.calls[0][0])
			expect(filter.params).toEqual(expect.arrayContaining([company.id, 23, "Posted", "Reversed"]))
			const accountJoin = new PgDialect().sqlToQuery(accountsQuery.leftJoin.mock.calls[0][1])
			expect(accountJoin.sql).toContain(
				'"chart_of_accounts"."company_id" = "gl_journal_entries"."company_id"'
			)
		}
	)

	it.each(["sales_book", "cash_receipts", "purchases_book", "cash_disbursements"] as const)(
		"batches all %s list account lines without N+1 requests or cross-entry inference",
		async journalKind => {
			const { service, db } = fixture([
				{ document: { ...record, journalKind, canonicalJournalEntryId: 23 }, invoice: null },
				{ document: { ...record, id: 8, journalKind, canonicalJournalEntryId: 24 }, invoice: null },
				{ document: { ...record, id: 9, journalKind }, invoice: null },
			])
			const line = (
				entryId: number,
				accountId: number,
				accountCode: string,
				debitAmount: string,
				creditAmount: string
			) => ({
				entryId,
				accountId,
				accountCode,
				accountName: `Company ${accountCode}`,
				debitAmount,
				creditAmount,
			})
			const firstLines = [
				line(23, 901, "CUSTOM-CASH", "112.00", "0.00"),
				line(23, 902, "CUSTOM-REVENUE", "0.00", "100.00"),
				line(23, 903, "CUSTOM-VAT", "0.00", "12.00"),
			]
			const secondLines = [
				line(24, 904, "CUSTOM-EXPENSE", "50.00", "0.00"),
				line(24, 901, "CUSTOM-CASH", "0.00", "50.00"),
			]
			const accountsQuery = query([...firstLines, ...secondLines])
			db.select.mockReturnValueOnce(accountsQuery)
			const { records } = await service.list({ journalKind }, "actor")
			expect(records[0]?.postedAccounts).toEqual(
				firstLines.map(({ entryId: _entryId, ...account }) => account)
			)
			expect(records[1]?.postedAccounts).toEqual(
				secondLines.map(({ entryId: _entryId, ...account }) => account)
			)
			expect(records[2]?.postedAccounts).toEqual([])
			expect(db.select).toHaveBeenCalledTimes(journalKind === "purchases_book" ? 5 : 4)
			const filter = new PgDialect().sqlToQuery(accountsQuery.where.mock.calls[0][0])
			expect(filter.params).toEqual(
				expect.arrayContaining([company.id, 23, 24, "Posted", "Reversed"])
			)
		}
	)

	it.each(["sales_book", "cash_receipts", "purchases_book", "cash_disbursements"] as const)(
		"hydrates %s detail with the same saved account identity after reload",
		async journalKind => {
			const { service, db } = fixture([
				{ document: { ...record, journalKind, canonicalJournalEntryId: 23 }, invoice: null },
			])
			db.select.mockReturnValueOnce(
				query([
					{
						entryId: 23,
						accountId: 901,
						accountCode: "CUSTOM-01",
						accountName: "Company cash",
						debitAmount: "100.00",
						creditAmount: "0.00",
					},
				])
			)
			const result = await service.get(record.id, "actor")
			expect(result.postedAccounts).toEqual([
				{
					accountId: 901,
					accountCode: "CUSTOM-01",
					accountName: "Company cash",
					debitAmount: "100.00",
					creditAmount: "0.00",
				},
			])
		}
	)

	it("does not fabricate posting accounts for legacy book rows", async () => {
		const { service, db } = fixture([{ document: record, invoice: null }])
		expect((await service.get(record.id, "actor")).postedAccounts).toEqual([])
		expect(db.select).toHaveBeenCalledTimes(3)
	})

	it.each([
		{ grossAmount: "999.00" },
		{ vatRate: "0.12" },
		{ taxTreatment: "tax_exempt" as const },
		{ documentType: "purchase" as const },
		{ journalKind: "cash_receipts" as const },
	])("rejects legacy financial edits %j without changing ledger or book data", async patch => {
		const { service, db } = fixture([record])
		await expect(service.update({ id: record.id, ...patch }, "actor")).rejects.toThrow(
			/no canonical posting/
		)
		expect(db.update).not.toHaveBeenCalled()
	})

	it.each([
		{ sourceModule: "sales-invoice" },
		{ sourceRecordId: "9" },
		{ canonicalJournalEntryId: 23 },
		{ reversalOfId: 3 },
	])("blocks independent changes to source-generated records: %j", async metadata => {
		const { service, db } = fixture([{ ...record, ...metadata }])
		await expect(service.update({ id: 7, description: "Changed" }, "actor")).rejects.toThrow(
			ConflictException
		)
		expect(db.update).not.toHaveBeenCalled()
	})

	it("guards generated records against deletion", async () => {
		const { service, db } = fixture([{ ...record, sourceModule: "payments" }])
		await expect(service.remove(7, "actor")).rejects.toThrow(ConflictException)
		expect(db.delete).not.toHaveBeenCalled()
	})

	it("saves legacy reference-only edits without writing account or amount changes", async () => {
		const { service, db, updateQuery } = fixture([record])
		updateQuery.returning.mockReturnValueOnce(
			query([{ ...record, description: "Reference corrected" }])
		)
		const updated = await service.update(
			{ id: record.id, description: "Reference corrected" },
			"actor"
		)
		expect(updated.description).toBe("Reference corrected")
		expect(updated.postedAccounts).toEqual([])
		const patch = db.update.mock.results[0]!.value.set.mock.calls[0][0]
		expect(patch.grossAmount).toBeUndefined()
		expect(patch.taxTreatment).toBeUndefined()
		expect(db.insert).not.toHaveBeenCalled()
	})

	it("a concurrent journal linkage prevents a previously manual row from being edited", async () => {
		const { service, updateQuery } = fixture([record])
		await expect(service.update({ id: 7, description: "Changed" }, "actor")).rejects.toThrow(
			ConflictException
		)
		const filter = new PgDialect().sqlToQuery(updateQuery.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([7, company.id]))
		expect(filter.sql).toContain('"canonical_journal_entry_id" is null')
		expect(filter.sql).toContain('"source_module" is null')
	})

	it("keeps mixed-tax invoice buckets in the Sales Book, including tax-treatment filters", async () => {
		const { service } = fixture([
			{
				document: { ...record, grossAmount: "1820.00", sourceModule: "sales-invoice" },
				invoice: snapshot,
			},
		])
		const result = await service.list({ taxTreatment: "tax_exempt" }, "actor")
		expect(result.records).toHaveLength(1)
		expect(result.records[0]).toMatchObject({
			vatableAmount: "1120.00",
			taxExemptAmount: "500.00",
			zeroRatedAmount: "200.00",
			vatAmount: "120.00",
		})
	})

	it("adds a source invoice link without changing mixed-tax invoice amounts", async () => {
		const { service } = fixture([{ document: record, invoice: snapshot, sourceInvoiceId: 45 }])
		const result = await service.get(7, "actor")
		expect(result.sourceInvoiceId).toBe(45)
		expect(result).toMatchObject(projectLooseleafSalesSnapshot(record.grossAmount, snapshot)!)
	})

	it("resolves every generated invoice source through its identity or invoice foreign key", async () => {
		const { service, selections } = fixture()
		await service.list({}, "actor")
		const link = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[3][1])
		for (const [module, table] of [
			["payments", "sales_payments"],
			["discounts", "sales_discounts"],
			["void-transactions", "void_transactions"],
			["sales-returns", "sales_returns"],
			["refund-transactions", "refund_transactions"],
		]) {
			expect(link.sql).toContain(`= '${module}' THEN (SELECT sales_invoice_id FROM public.${table}`)
		}
		expect(link.sql).toContain("= 'sales-invoice' THEN CASE")
		expect(link.sql).toContain(
			'"linked_book_invoice"."company_id" = "looseleaf_source_documents"."company_id"'
		)
		expect(link.sql).toContain('"linked_book_invoice"."status" <>')
		expect(link.params).toEqual(expect.arrayContaining(["draft", "sale"]))
		expect(link.sql).toContain('"original_book_source"."source_record_id"')
		expect(link.sql).toContain("~ '^[0-9]{1,10}$'")
		expect(link.sql).toContain("ELSE NULL END")
		expect(link.sql).not.toContain("invoice_no")
		const original = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[0][1])
		expect(original.sql).toContain(
			'"original_book_source"."company_id" = "looseleaf_source_documents"."company_id"'
		)
	})

	it.each(["posted", "reversed"])(
		"authorizes linked %s Sales Book records",
		async postingStatus => {
			const { service } = fixture([
				{ document: { ...record, postingStatus }, invoice: null, sourceInvoiceId: 45 },
			])
			await expect(service.resolveSalesBookInvoice(7, "actor")).resolves.toEqual({
				companyId: company.id,
				invoiceId: 45,
			})
		}
	)

	it.each([
		{ label: "manual", changes: {} },
		{ label: "import", changes: { sourceModule: "import", sourceRecordId: "45" } },
		{ label: "malformed", changes: { sourceModule: "sales-invoice", sourceRecordId: "45;DROP" } },
		{ label: "foreign invoice", changes: { sourceModule: "sales-invoice", sourceRecordId: "46" } },
	])("does not guess an invoice for a $label source", async ({ changes }) => {
		const { service } = fixture([
			{ document: { ...record, ...changes }, invoice: null, sourceInvoiceId: null },
		])
		await expect(service.resolveSalesBookInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it.each([
		{ documentType: "purchase" },
		{ journalKind: "cash_receipts" },
		{ postingStatus: "draft" },
		{ postingStatus: "unposted" },
	])("does not expose source invoices for an ineligible journal record: %j", async changes => {
		const { service } = fixture([
			{ document: { ...record, ...changes }, invoice: null, sourceInvoiceId: 45 },
		])
		await expect(service.resolveSalesBookInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN])(
		"rejects invalid journal identity %s before looking up company records",
		async id => {
			const { service, db } = fixture()
			await expect(service.resolveSalesBookInvoice(id, "actor")).rejects.toThrow(
				BadRequestException
			)
			expect(db.select).not.toHaveBeenCalled()
		}
	)

	it.each([
		{ label: "fully paid", grossAmount: "1820.00", postingStatus: "posted" },
		{ label: "partially paid", grossAmount: "910.00", postingStatus: "posted" },
		{ label: "reversed partial payment", grossAmount: "-910.00", postingStatus: "reversed" },
	])(
		"resolves the source invoice for a $label cash receipt through the payment ID",
		async changes => {
			const { service } = fixture([
				{
					document: {
						...record,
						...changes,
						journalKind: "cash_receipts",
						sourceModule: "payments",
						sourceRecordId: "8",
					},
					invoice: snapshot,
					sourceInvoiceId: 45,
				},
			])
			await expect(service.resolveCashReceiptsInvoice(7, "actor")).resolves.toEqual({
				companyId: company.id,
				invoiceId: 45,
			})
		}
	)

	it.each([
		{ label: "manual", changes: {} },
		{ label: "malformed payment", changes: { sourceModule: "payments", sourceRecordId: "8;45" } },
		{ label: "unknown source", changes: { sourceModule: "import", sourceRecordId: "45" } },
		{ label: "foreign invoice", changes: { sourceModule: "payments", sourceRecordId: "46" } },
		{ label: "draft invoice", changes: { sourceModule: "payments", sourceRecordId: "47" } },
	])("does not expose a linked invoice for a $label cash receipt", async ({ changes }) => {
		const { service } = fixture([
			{
				document: { ...record, ...changes, journalKind: "cash_receipts" },
				invoice: null,
				sourceInvoiceId: null,
			},
		])
		await expect(service.resolveCashReceiptsInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it.each([
		{ journalKind: "sales_book" },
		{ journalKind: "cash_disbursements" },
		{ documentType: "purchase" },
		{ postingStatus: "unposted" },
		{ postingStatus: "draft" },
	])("rejects a non-Cash-Receipts or unposted record at the cash endpoint: %j", async changes => {
		const { service } = fixture([
			{
				document: { ...record, journalKind: "cash_receipts", ...changes },
				invoice: null,
				sourceInvoiceId: 45,
			},
		])
		await expect(service.resolveCashReceiptsInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it("scopes cash receipt source lookup to the actor company", async () => {
		const { service, selections } = fixture()
		await expect(service.resolveCashReceiptsInvoice(7, "actor")).rejects.toThrow(NotFoundException)
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([company.id, 7]))
	})

	it("preserves proportional mixed-tax amounts when resolving a partial collection's invoice", async () => {
		const { service } = fixture([
			{
				document: {
					...record,
					journalKind: "cash_receipts",
					sourceModule: "payments",
					sourceRecordId: "8",
					grossAmount: "910.00",
				},
				invoice: snapshot,
				sourceInvoiceId: 45,
			},
		])
		const result = await service.get(7, "actor")
		expect(result).toMatchObject({
			sourceInvoiceId: 45,
			sourceRecordId: "8",
			grossAmount: "910.00",
			vatableAmount: "560.00",
			taxExemptAmount: "250.00",
			zeroRatedAmount: "100.00",
			vatAmount: "60.00",
		})
	})
})

describe("cash disbursement proof source identity", () => {
	it.each(["posted", "reversed"])(
		"reads a %s payment proof through its voucher, preserving journal values",
		async postingStatus => {
			const { service, db } = fixture([
				{
					document: {
						...record,
						documentType: "purchase",
						journalKind: "cash_disbursements",
						postingStatus,
						sourceModule: "accounts-payable",
						sourceRecordId: "91",
					},
					invoice: null,
					sourcePurchaseInvoiceId: 701,
					sourcePaymentVoucherId: 91,
				},
			])
			const attachment = {
				attachmentKey: "proof-key",
				fileName: "proof.pdf",
				contentType: "application/pdf",
				size: 100,
			}
			const voucherQuery = query([attachment])
			db.select.mockReturnValueOnce(voucherQuery)
			await expect(service.getCashDisbursementPaymentProof(7, "actor")).resolves.toEqual({
				companyId: company.id,
				attachment,
			})
			const filter = new PgDialect().sqlToQuery(voucherQuery.where.mock.calls[0][0])
			expect(filter.params).toEqual(expect.arrayContaining([91, company.id, "paid", "reversed"]))
			expect(filter.params).not.toContain(701)
			expect(db.update).not.toHaveBeenCalled()
			expect(db.insert).not.toHaveBeenCalled()
		}
	)
	it("resolves only company-scoped paid vouchers for Cash Disbursements, including reversals", async () => {
		const { service, selections } = fixture()
		await service.list({}, "actor")
		const join = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[5][1])
		expect(join.sql).toContain(
			'"linked_payment_voucher"."company_id" = "looseleaf_source_documents"."company_id"'
		)
		expect(join.sql).toContain("accounts-payable-reversal")
		expect(join.sql).toContain('"original_book_source"."source_record_id"')
		expect(join.sql).not.toContain("invoice_no")
		expect(join.params).toEqual(
			expect.arrayContaining(["paid", "reversed", "purchase", "cash_disbursements"])
		)
	})
	it.each([
		{ documentType: "sale" },
		{ journalKind: "purchases_book" },
		{ journalKind: "cash_receipts" },
		{ postingStatus: "draft" },
		{ sourcePaymentVoucherId: null },
	])("rejects ineligible or unlinked journal records: %j", async changes => {
		const { sourcePaymentVoucherId = 91, ...documentChanges } = changes as Record<string, unknown>
		const { service, db } = fixture([
			{
				document: {
					...record,
					documentType: "purchase",
					journalKind: "cash_disbursements",
					...documentChanges,
				},
				invoice: null,
				sourcePaymentVoucherId,
			},
		])
		await expect(service.getCashDisbursementPaymentProof(7, "actor")).rejects.toThrow(
			NotFoundException
		)
		expect(db.select).toHaveBeenCalledTimes(3)
	})
	it("keeps older payments with no proof distinct from missing vouchers", async () => {
		const { service, db } = fixture([
			{
				document: { ...record, documentType: "purchase", journalKind: "cash_disbursements" },
				invoice: null,
				sourcePaymentVoucherId: 91,
			},
		])
		db.select.mockReturnValueOnce(
			query([{ attachmentKey: null, fileName: null, contentType: null, size: null }])
		)
		await expect(service.getCashDisbursementPaymentProof(7, "actor")).resolves.toEqual({
			companyId: company.id,
			attachment: null,
		})
	})
	it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
		"rejects invalid record identity %s before lookup",
		async id => {
			const { service, db } = fixture()
			await expect(service.getCashDisbursementPaymentProof(id, "actor")).rejects.toThrow(
				BadRequestException
			)
			expect(db.select).not.toHaveBeenCalled()
		}
	)
})

describe("signed book projections", () => {
	it.each(["sale", "purchase"] as const)(
		"reverses %s gross and VAT without clamping away the movement",
		documentType => {
			const positive = projectLooseleafDocument({
				documentType,
				taxTreatment: "vatable",
				grossAmount: "1120.00",
				vatRate: "0.12",
			})
			const reversal = projectLooseleafDocument({
				documentType,
				taxTreatment: "vatable",
				grossAmount: "-1120.00",
				vatRate: "0.12",
			})
			for (const key of Object.keys(positive) as Array<keyof typeof positive>)
				expect(Number(positive[key]) + Number(reversal[key])).toBe(0)
		}
	)
	it("preserves signed partial receipt allocation for mixed-tax invoices", () => {
		expect(projectLooseleafSalesSnapshot("-910.00", snapshot)).toEqual({
			vatExclusiveAmount: "-850.00",
			vatAmount: "-60.00",
			vatableAmount: "-560.00",
			taxExemptAmount: "-250.00",
			zeroRatedAmount: "-100.00",
		})
	})
})

describe("Purchases Book supplier invoice identity", () => {
	const purchase = {
		...record,
		documentType: "purchase",
		journalKind: "purchases_book",
		sourceModule: "accounts-payable",
		sourceRecordId: "41",
	}
	it("projects existing PO references in list/get without changing source references or purchase amounts", async () => {
		const purchaseOrder = { id: 12, poNo: "PO-2026-000012", referenceNo: "Supplier order 83" }
		for (const get of [false, true]) {
			const { service, db } = fixture([
				{ document: purchase, invoice: null, sourcePurchaseInvoiceId: 41, purchaseOrder },
			])
			const result = get
				? await service.get(7, "actor")
				: (await service.list({ journalKind: "purchases_book" }, "actor")).records[0]
			expect(result).toMatchObject({
				purchaseOrderId: 12,
				purchaseOrderNo: "PO-2026-000012",
				purchaseOrderReferenceNo: "Supplier order 83",
				referenceNo: purchase.referenceNo,
				invoiceNo: purchase.invoiceNo,
				grossAmount: "1120.00",
				...projectLooseleafDocument(purchase as never),
			})
			expect(db.select).toHaveBeenCalledTimes(get ? 3 : 4)
			expect(db.insert).not.toHaveBeenCalled()
			expect(db.update).not.toHaveBeenCalled()
		}
	})
	it("matches PO references through exact company/branch invoice joins and makes both numbers searchable", async () => {
		const { service, selections } = fixture()
		await service.list({ journalKind: "purchases_book", search: "Supplier order 83" }, "actor")
		const join = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[6][1])
		expect(join.sql).toContain(
			'"linked_purchase_order"."id" = "linked_purchase_invoice"."purchase_order_id"'
		)
		expect(join.sql).toContain(
			'"linked_purchase_order"."company_id" = "looseleaf_source_documents"."company_id"'
		)
		expect(join.sql).toContain(
			'"linked_purchase_order"."branch_id" IS NOT DISTINCT FROM "linked_purchase_invoice"."branch_id"'
		)
		const invoiceJoin = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[4][1])
		expect(invoiceJoin.sql).toContain(
			'"linked_purchase_invoice"."branch_id" IS NOT DISTINCT FROM "looseleaf_source_documents"."branch_id"'
		)
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.sql).toContain('"linked_purchase_order"."po_no" ilike')
		expect(filter.sql).toContain('"linked_purchase_order"."reference_no" ilike')
		expect(filter.params).toContain("%Supplier order 83%")
	})
	it.each([
		{},
		{ sourcePurchaseInvoiceId: 41, purchaseOrder: null },
		{
			sourcePurchaseInvoiceId: null,
			purchaseOrder: { id: 12, poNo: "NO-GUESSED-PO", referenceNo: null },
		},
	])("leaves unresolved or direct purchase PO references empty: %j", async source => {
		const { service } = fixture([{ document: purchase, invoice: null, ...source }])
		expect(await service.get(7, "actor")).toMatchObject({
			purchaseOrderId: null,
			purchaseOrderNo: null,
			purchaseOrderReferenceNo: null,
		})
	})
	it("adds explicit PO reference export columns to Purchases Book without changing existing reference columns", () => {
		const columns = LOOSELEAF_BOOK_DEFINITIONS["purchases-book-journal"].columns
		expect(columns.map(column => column.key)).toEqual(
			expect.arrayContaining(["referenceNo", "purchaseOrderNo", "purchaseOrderReferenceNo"])
		)
		expect(
			LOOSELEAF_BOOK_DEFINITIONS["sales-book-journal"].columns.some(
				column => column.key === "purchaseOrderNo"
			)
		).toBe(false)
	})

	it("resolves AP invoice primary keys and reversals only in the Purchases Book", async () => {
		const { service, selections } = fixture()
		await service.list({}, "actor")
		const link = new PgDialect().sqlToQuery(selections[2]!.leftJoin.mock.calls[4][1])
		expect(link.sql).toContain(
			'"linked_purchase_invoice"."company_id" = "looseleaf_source_documents"."company_id"'
		)
		expect(link.params).toEqual(
			expect.arrayContaining(["purchase", "purchases_book", "posted", "reversed"])
		)
		expect(link.sql).toContain("IN ('accounts-payable', 'accounts-payable-reversal')")
		expect(link.sql).toContain('"original_book_source"."source_record_id"')
		expect(link.sql).toContain('"original_book_source"."journal_kind" = \'purchases_book\'')
		expect(link.sql).toContain("~ '^[0-9]{1,10}$'")
		expect(link.sql).not.toContain("invoice_no")
	})

	it.each([
		{ sourceModule: "accounts-payable", postingStatus: "posted", grossAmount: "1120.00" },
		{
			sourceModule: "accounts-payable-reversal",
			postingStatus: "posted",
			grossAmount: "-1120.00",
			reversalOfId: 6,
		},
		{ sourceModule: "accounts-payable", postingStatus: "reversed", grossAmount: "1120.00" },
	])("resolves the same AP supplier invoice for its eligible movement: %j", async changes => {
		const { service } = fixture([
			{ document: { ...purchase, ...changes }, invoice: null, sourcePurchaseInvoiceId: 41 },
		])
		await expect(service.resolvePurchasesBookInvoice(7, "actor")).resolves.toEqual({
			companyId: company.id,
			purchaseInvoiceId: 41,
		})
	})

	it.each([
		{ label: "manual", sourceModule: null, sourceRecordId: null },
		{ label: "imported", sourceModule: "seeded-vat-book", sourceRecordId: "41" },
		{ label: "malformed", sourceModule: "accounts-payable", sourceRecordId: "41;DROP" },
		{ label: "foreign AP invoice", sourceModule: "accounts-payable", sourceRecordId: "42" },
		{ label: "unposted AP invoice", sourceModule: "accounts-payable", sourceRecordId: "43" },
	])("does not guess a supplier attachment for a $label movement", async changes => {
		const { service } = fixture([
			{ document: { ...purchase, ...changes }, invoice: null, sourcePurchaseInvoiceId: null },
		])
		await expect(service.resolvePurchasesBookInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it.each([
		{ documentType: "sale" },
		{ journalKind: "sales_book" },
		{ journalKind: "cash_disbursements", sourceRecordId: "41" },
		{ postingStatus: "unposted" },
		{ postingStatus: "draft" },
	])("rejects sales, voucher identities and unposted movements: %j", async changes => {
		const { service } = fixture([
			{ document: { ...purchase, ...changes }, invoice: null, sourcePurchaseInvoiceId: 41 },
		])
		await expect(service.resolvePurchasesBookInvoice(7, "actor")).rejects.toThrow(NotFoundException)
	})

	it("preserves purchase VAT math while adding supplier source identity", async () => {
		const { service } = fixture([
			{ document: purchase, invoice: null, sourcePurchaseInvoiceId: 41 },
		])
		expect(await service.get(7, "actor")).toMatchObject({
			sourceInvoiceId: null,
			sourcePurchaseInvoiceId: 41,
			...projectLooseleafDocument(purchase as never),
		})
	})

	it("reads attachment fields only from the resolved same-company posted AP row", async () => {
		const { service, db } = fixture([
			{ document: purchase, invoice: null, sourcePurchaseInvoiceId: 41 },
		])
		const attachment = {
			attachmentKey:
				"companies/company-a/supplier-invoices/11111111-1111-4111-8111-111111111111.pdf",
			attachmentUrl: "/upload/file?key=ignored-by-controller",
			fileName: "invoice.pdf",
			contentType: "application/pdf",
			size: 20,
		}
		const attachmentQuery = query([attachment])
		db.select.mockReturnValueOnce(attachmentQuery)
		await expect(service.getPurchasesBookInvoiceAttachment(7, "actor")).resolves.toEqual({
			companyId: company.id,
			attachment,
		})
		const filter = new PgDialect().sqlToQuery(attachmentQuery.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([41, company.id, "posted", "reversed"]))
	})

	it("distinguishes a linked supplier invoice without an upload from an unavailable AP invoice", async () => {
		for (const rows of [[{ attachmentKey: null }], []]) {
			const { service, db } = fixture([
				{ document: purchase, invoice: null, sourcePurchaseInvoiceId: 41 },
			])
			db.select.mockReturnValueOnce(query(rows))
			if (rows.length)
				await expect(service.getPurchasesBookInvoiceAttachment(7, "actor")).resolves.toEqual({
					companyId: company.id,
					attachment: null,
				})
			else
				await expect(service.getPurchasesBookInvoiceAttachment(7, "actor")).rejects.toThrow(
					NotFoundException
				)
		}
	})

	it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
		"rejects malformed Purchases Book ID %s",
		async id => {
			const { service, db } = fixture()
			await expect(service.resolvePurchasesBookInvoice(id, "actor")).rejects.toThrow(
				BadRequestException
			)
			expect(db.select).not.toHaveBeenCalled()
		}
	)
})
