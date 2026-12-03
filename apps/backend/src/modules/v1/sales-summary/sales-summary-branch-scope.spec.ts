import { PgDialect } from "drizzle-orm/pg-core"

import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"

import { requireReadingActor } from "./reading-access"
import { SalesSummaryService } from "./sales-summary.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("No DB in summary scope tests")
	}),
}))
jest.mock("@/common/security/company-branch-scope", () => ({
	resolveCompanyBranchScope: jest.fn(),
}))
jest.mock("./reading-access", () => ({ requireReadingActor: jest.fn() }))

const columns = new Set([
	"id",
	"branch_id",
	"invoice_no",
	"transaction_date",
	"status",
	"gross_amount",
	"vat_exempt_amount",
	"net_amount",
	"sc_pwd_discount",
	"beneficiary_id_type",
	"discount_beneficiary_name",
	"sales_invoice_id",
	"return_amount",
	"returned_at",
	"refund_amount",
	"refunded_at",
])
function fixture(branchId: number | null = 3, noInvoices = false) {
	jest
		.mocked(requireReadingActor)
		.mockResolvedValue({ id: "user", companyId: "company-a" } as never)
	jest
		.mocked(resolveCompanyBranchScope)
		.mockResolvedValue({ companyId: "company-a", branchId } as never)
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async (query: unknown) => {
		const compiled = new PgDialect().sqlToQuery(query as never)
		queries.push(compiled)
		if (compiled.sql.includes("AS adjustment")) return []
		if (compiled.sql.includes("FROM sales_invoice"))
			return noInvoices
				? []
				: [
						{
							id: 10,
							invoiceNo: "NORTH-10",
							transactionDate: "2026-12-03",
							status: "posted",
							grossAmount: "100.00",
							vatExemptAmount: "100.00",
							netAmount: "80.00",
							scPwdDiscount: "20.00",
							beneficiaryIdType: "senior_citizen",
							discountBeneficiaryName: "North beneficiary",
						},
					]
		throw new Error("Unexpected database operation")
	})
	const db = {
		execute,
		select: () => ({
			from: () => ({ where: () => ({ limit: async () => [{ legalName: "Company A" }] }) }),
		}),
	}
	const service = Object.create(SalesSummaryService.prototype) as SalesSummaryService
	Object.defineProperty(service, "db", { value: db })
	const internal = service as unknown as {
		tableColumns: (name: string) => Promise<Set<string>>
		groupAllocations: () => Promise<Map<number, unknown[]>>
		discountRows: () => Promise<unknown[]>
	}
	jest.spyOn(internal, "tableColumns").mockResolvedValue(columns)
	jest.spyOn(internal, "groupAllocations").mockResolvedValue(new Map())
	jest.spyOn(internal, "discountRows").mockResolvedValue([])
	return { service, execute, queries, internal }
}

beforeEach(() => jest.clearAllMocks())

it("filters statutory beneficiary names and financial facts by the verified invoice branch", async () => {
	const f = fixture()
	const rows = await f.service.statutoryBook("user", {
		book: "senior_citizen",
		from: "2026-12-03",
		to: "2026-12-03",
	})
	expect(JSON.stringify(rows)).toContain("North beneficiary")
	const invoice = f.queries.find(query => query.sql.includes("FROM sales_invoice"))!
	expect(invoice.sql).toContain("sales_invoice.branch_id=")
	expect(invoice.params.slice(0, 2)).toEqual(["company-a", 3])
	const adjustments = f.queries.filter(query => query.sql.includes("AS adjustment"))
	expect(adjustments).toHaveLength(2)
	for (const query of adjustments) {
		expect(query.sql).toContain("sales_invoice.id IN")
		expect(query.params.slice(0, 2)).toEqual(["company-a", 10])
	}
})

it("applies the same branch restriction to summary/PDF source reads", async () => {
	const f = fixture()
	await f.service.salesSummary("user", { from: "2026-12-03", to: "2026-12-03" }, "read")
	expect(f.queries[0]!.params.slice(0, 2)).toEqual(["company-a", 3])
	expect(resolveCompanyBranchScope).toHaveBeenCalledWith(
		expect.objectContaining({ companyId: "company-a" }),
		{ write: false },
		expect.anything()
	)
})

it("allows verified admin All without an artificial branch predicate", async () => {
	const f = fixture(null)
	await f.service.statutoryBook("admin", { book: "senior_citizen", to: "2026-12-03" })
	expect(f.queries[0]!.params[0]).toBe("company-a")
	expect(f.queries[0]!.sql).not.toContain("sales_invoice.branch_id=")
})

it("does not load company-wide adjustments when no invoice IDs are visible", async () => {
	const f = fixture(3, true)
	expect(
		await f.service.statutoryBook("user", { book: "senior_citizen", to: "2026-12-03" })
	).toEqual([])
	expect(f.queries).toHaveLength(1)
})

it("denies a legacy source without branch attribution instead of exposing company data", async () => {
	const f = fixture()
	jest.mocked(f.internal.tableColumns).mockResolvedValue(new Set(["id"]))
	await expect(
		f.service.statutoryBook("user", { book: "senior_citizen", to: "2026-12-03" })
	).rejects.toThrow(/Branch-attributed invoice evidence/)
	expect(f.execute).not.toHaveBeenCalled()
})
