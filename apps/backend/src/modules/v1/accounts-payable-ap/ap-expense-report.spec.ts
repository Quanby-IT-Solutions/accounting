import { PgDialect } from "drizzle-orm/pg-core"

import { AccountsPayableService } from "./accounts-payable-ap.service"

const opening = {
	id: 101,
	invoiceId: 12,
	invoiceNo: "PI-012",
	supplierName: "Example Supplier",
	entryDate: new Date("2026-11-30T16:00:00.000Z"),
	journalReference: "AP-012",
	accountCode: "5020",
	accountName: "Office Supplies Expense",
	memo: "Printed envelopes",
	journalDescription: "Supplier invoice posting",
	debitAmount: "450.00",
	creditAmount: "0.00",
}

function fixture(branchId: number | null) {
	const reversal = {
		...opening,
		id: 201,
		entryDate: new Date("2026-12-09T16:17:00.000Z"),
		journalReference: "AP-012-REV",
		memo: null,
		journalDescription: "Reverse supplier invoice posting",
		debitAmount: "0.00",
		creditAmount: "450.00",
	}
	const query = {
		from: jest.fn().mockReturnThis(),
		innerJoin: jest.fn().mockReturnThis(),
		leftJoin: jest.fn().mockReturnThis(),
		where: jest.fn().mockReturnThis(),
		orderBy: jest.fn().mockResolvedValue([reversal, opening]),
	}
	const service: AccountsPayableService = Object.create(AccountsPayableService.prototype)
	Object.assign(service, {
		db: { select: jest.fn().mockReturnValue(query) },
		resolveUserWorkspace: jest.fn().mockResolvedValue({ companyId: "company-a", branchId }),
	})
	return { service, query, dialect: new PgDialect() }
}

it("reports invoice expense debits and explicit reversals as separate dated movements", async () => {
	const { service, query, dialect } = fixture(7)
	const report = await service.listExpenses(
		{ dateFrom: "2026-12-01", dateTo: "2026-12-10" },
		"actor"
	)
	expect(report).toMatchObject([
		{
			id: 201,
			invoiceId: 12,
			postingDate: "2026-12-10",
			journalReference: "AP-012-REV",
			description: "Reverse supplier invoice posting",
			debitAmount: "0.00",
			creditAmount: "450.00",
		},
		{
			id: 101,
			invoiceId: 12,
			postingDate: "2026-12-01",
			journalReference: "AP-012",
			description: "Printed envelopes",
			debitAmount: "450.00",
			creditAmount: "0.00",
		},
	])
	const journalJoin = dialect.sqlToQuery(query.innerJoin.mock.calls[0]![1])
	expect(journalJoin.sql).toContain(
		'"gl_journal_entries"."id" = "purchase_invoice"."journal_entry_id"'
	)
	expect(journalJoin.sql).toContain(
		'"gl_journal_entries"."id" = "purchase_invoice"."reversal_journal_entry_id"'
	)
	expect(journalJoin.params).toEqual([
		"accounts-payable",
		"ap_supplier_invoice",
		"ap_supplier_invoice_reversal",
	])
	const accountsJoin = dialect.sqlToQuery(query.innerJoin.mock.calls[3]![1])
	expect(accountsJoin.sql).toContain(
		'"chart_of_accounts"."company_id" = "purchase_invoice"."company_id"'
	)
	expect(accountsJoin.params).toEqual(["expense"])
	const supplierJoin = dialect.sqlToQuery(query.leftJoin.mock.calls[0]![1])
	expect(supplierJoin.sql).toContain('"suppliers"."company_id" =')
	expect(supplierJoin.params).toEqual(["company-a"])
	const criteria = dialect.sqlToQuery(query.where.mock.calls[0]![0])
	expect(criteria.sql).toContain('"purchase_invoice"."branch_id" =')
	expect(criteria.sql).toContain('"gl_journal_entries"."branch_id" =')
	expect(criteria.params).toEqual([
		"company-a",
		7,
		7,
		"posted",
		"reversed",
		"Posted",
		"Reversed",
		"2026-11-30T16:00:00.000Z",
		"2026-12-10T16:00:00.000Z",
	])
})

it("omits branch restriction only for a company-wide workspace", async () => {
	const { service, query, dialect } = fixture(null)
	await service.listExpenses({}, "actor")
	const criteria = dialect.sqlToQuery(query.where.mock.calls[0]![0])
	expect(criteria.sql).not.toContain('"branch_id"')
	expect(criteria.params).toEqual(["company-a", "posted", "reversed", "Posted", "Reversed"])
})
