import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	ExportAccountingAuditEventsSchema,
	PageAccountingAuditEventsSchema,
	RecordAccountingAuditOutputSchema,
	SearchAccountingAuditEventsSchema,
} from "@repo/contracts/accounting-audit-schema"
import { salesInvoices } from "@repo/db/schema"

import {
	auditFilterEvidence,
	invoiceAuditQuery,
	manilaAuditRange,
} from "./accounting-audit-filters"
import { salesInvoiceRecordEvents } from "./accounting-audit.records"
import { AccountingAuditService } from "./accounting-audit.service"

const fields = ["invoiceNo", "buyer", "tin", "user", "module", "activity", "reference"] as const

describe("Audit Trail search field", () => {
	it.each(fields)("accepts a selected %s field on searches and exports", queryField => {
		const filters = { query: "  Audit query  ", queryField, dateTo: "2026-12-20" }
		const expected = { ...filters, query: "Audit query" }
		expect(SearchAccountingAuditEventsSchema.parse(filters)).toMatchObject(expected)
		expect(ExportAccountingAuditEventsSchema.parse(filters)).toMatchObject(expected)
		expect(
			RecordAccountingAuditOutputSchema.parse({ filters, format: "pdf", recordCount: 0 }).filters
		).toMatchObject(expected)
		expect(PageAccountingAuditEventsSchema.safeParse(filters).success).toBe(false)
	})

	it("retains the search field but redacts its value in evidence", () => {
		const filters = ExportAccountingAuditEventsSchema.parse({
			query: "123-456-789-000",
			queryField: "tin",
		})
		expect(auditFilterEvidence(filters)).toMatchObject({ queryField: "tin", query: "[masked]" })
	})

	it("rejects unknown fields", () => {
		expect(
			SearchAccountingAuditEventsSchema.safeParse({ query: "any", queryField: "rawEvidence" })
				.success
		).toBe(false)
	})

	it("restricts invoice-specific predicates to the selected column", () => {
		const dialect = new PgDialect()
		const search = (query: string, field: (typeof fields)[number]) =>
			dialect.sqlToQuery(invoiceAuditQuery(query, field)!)
		const number = search("SI-%_47", "invoiceNo")
		expect(number.sql).toContain("invoice_no")
		expect(number.sql).not.toContain("source_customer_name")
		expect(number.params).toEqual(["SI-%_47"])
		const buyer = search("Example", "buyer")
		expect(buyer.sql).toContain("source_customer_name")
		expect(buyer.sql).not.toContain("invoice_no")
		expect(buyer.sql).toContain("invoice_posted")
		const tin = search("123 456-789", "tin")
		expect(tin.sql).toContain("regexp_replace")
		expect(tin.params).toContain("123456789")
		expect(tin.sql).not.toContain("invoice_no")
		expect(search("not a TIN", "tin").sql).toBe("false")
	})

	it("matches each generated invoice event against its selected visible column", async () => {
		const workspace = { companyId: "company", branchId: null, role: "accountant", isAdmin: true }
		const record = {
			id: 7,
			companyId: "company",
			branchId: null,
			terminalId: null,
			cashierId: "actor-ref",
			userName: null,
			userRole: null,
			invoiceNo: "SI-00047",
			receiptNo: "SI-00047",
			status: "posted",
			netAmount: "100.00",
			balanceDue: "0.00",
			outputVatAmount: "0.00",
			createdAt: new Date("2026-12-19T01:00:00Z"),
			postedAt: new Date("2026-12-20T01:00:00Z"),
			invoiceMatch: false,
		}
		const service: AccountingAuditService = Object.assign(
			Object.create(AccountingAuditService.prototype),
			{
				db: drizzle.mock(),
				sourceRows: async (label: string) => (label === "sales-invoices" ? [record] : []),
			}
		)
		const search = async (query: string, queryField?: (typeof fields)[number]) =>
			(
				await service["derivedEvents"](
					workspace,
					{ query, queryField, limit: 50 },
					{
						branch: { branchId: undefined, includeUnassignedBranch: false },
						invoiceScope: eq(salesInvoices.companyId, "company"),
						invoiceFilter: undefined,
						dates: manilaAuditRange({}),
						query,
						invoiceQuery: invoiceAuditQuery(query, queryField),
					}
				)
			).map(event => event.action)
		expect(await search("Posted sales invoice", "activity")).toEqual(["post"])
		expect(await search("Posted sales invoice", "reference")).toEqual([])
		expect(await search("SYSTEM", "user")).toEqual(["create", "post"])
		expect(await search("actor-ref", "user")).toEqual(["create", "post"])
		expect(await search("actor-ref")).toEqual(["create", "post"])
		expect(await search("sales-invoice", "module")).toEqual(["create", "post"])
		expect(await search("i-00047", "reference")).toEqual(["create", "post"])
	})

	it("does not substitute a generated activity when the recorded counterpart did not match", async () => {
		const derived = salesInvoiceRecordEvents({
			id: 7,
			companyId: "company",
			branchId: 4,
			terminalId: null,
			cashierId: null,
			userName: null,
			userRole: null,
			invoiceNo: "SI-00047",
			receiptNo: "SI-00047",
			status: "posted",
			netAmount: "100.00",
			balanceDue: "0.00",
			outputVatAmount: "0.00",
			createdAt: new Date("2026-12-19T01:00:00Z"),
			postedAt: new Date("2026-12-20T01:00:00Z"),
		}).slice(0, 1)
		const lookup = jest.fn().mockResolvedValue(derived)
		const service: AccountingAuditService = Object.assign(
			Object.create(AccountingAuditService.prototype),
			{
				workspace: async () => ({
					companyId: "company",
					branchId: 4,
					role: "accountant",
					isAdmin: false,
				}),
				derivedEvents: async () => derived,
				db: {
					select: () => ({
						from: () => ({
							leftJoin: () => ({
								where: () => ({ orderBy: () => ({ limit: async () => [] }) }),
							}),
						}),
					}),
					selectDistinct: () => ({
						from: () => ({ leftJoin: () => ({ where: lookup }) }),
					}),
				},
			}
		)
		const input = {
			query: "Created sales invoice SI-00047",
			queryField: "activity",
			dateFrom: "2026-12-19",
			dateTo: "2026-12-20",
			limit: 50,
		} as const
		expect(await service["query"](input, "actor")).toEqual([])
		const predicate = new PgDialect().sqlToQuery(lookup.mock.calls[0]![0])
		expect(predicate.sql).toContain('"audit_logs"."company_id"')
		expect(predicate.sql).toContain('"audit_logs"."branch_id"')
		expect(predicate.sql).toContain('"audit_logs"."created_at"')
		expect(predicate.params).not.toContain(input.query)
	})
})
