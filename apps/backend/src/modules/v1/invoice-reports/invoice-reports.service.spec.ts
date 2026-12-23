import { ConflictException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { isPlatformAdministrator, requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"

import { InvoiceReportsService } from "./invoice-reports.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Invoice report tests must not connect to a database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))

const input = { from: "2026-12-01", to: "2026-12-31" }
const actor = { id: "actor", companyId: "company-a", isAdmin: false, branchId: 999 }
const previousOwnBillingCompany = process.env.ESP_OWN_BILLING_COMPANY_ID
function reportRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		invoiceNo: "BR-000001",
		issueDate: "2026-12-02",
		branchId: 2,
		branchName: "Branch 2",
		customerName: "Buyer",
		status: "posted",
		deliveryStatus: "sent",
		includedInFinancials: true,
		originalAmount: "100.00",
		postedCreditMemoAmount: "30.00",
		postedStandaloneRefundAmount: "0.00",
		postedTenderRefundAmount: "30.00",
		outstandingAmount: "0.00",
		...overrides,
	}
}
function fixture() {
	const home = { isAdmin: false, role: "accountant", branchId: 2 }
	const data = {
		rows: [reportRow()],
		invalid: false,
		totals: {
			recordCount: "1",
			issuedCount: "1",
			draftCount: "0",
			voidedCount: "0",
			cancelledCount: "0",
			originalInvoiced: "100.00",
			credits: "30.00",
			netInvoiced: "70.00",
			outstanding: "0.00",
			tenderRefunds: "30.00",
		},
	}
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FROM users")) return { rows: [home] }
		if (query.sql.includes("SELECT id FROM branches")) return { rows: [{ id: 2 }] }
		if (query.sql.includes("WITH source AS MATERIALIZED")) return { rows: [data] }
		throw new Error("Unexpected report query")
	})
	const service = Object.create(InvoiceReportsService.prototype) as InvoiceReportsService
	Object.defineProperty(service, "db", { value: { execute } })
	return { service, home, data, queries, execute }
}

beforeEach(() => {
	delete process.env.ESP_OWN_BILLING_COMPANY_ID
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
	jest.clearAllMocks()
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
})
afterEach(() => {
	if (previousOwnBillingCompany === undefined) delete process.env.ESP_OWN_BILLING_COMPANY_ID
	else process.env.ESP_OWN_BILLING_COMPANY_ID = previousOwnBillingCompany
})

it("offers own-billing reporting only for the configured company's fresh home administrator", async () => {
	const f = fixture()
	f.home.isAdmin = true
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ ...actor, isAdmin: true, homeCompanyId: "company-a" } as never)
	process.env.ESP_OWN_BILLING_COMPANY_ID = "company-a"
	await expect(f.service.overview(input, "actor")).resolves.toMatchObject({
		ownBillingAvailable: true,
	})
	expect(f.queries.at(-1)!.sql).not.toContain("i.own_billing")
})

it.each([undefined, "", "company-b", "*", " company-a "])(
	"does not enable own-billing reporting from missing, wrong or malformed identity %s",
	async company => {
		const f = fixture()
		f.home.isAdmin = true
		jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, isAdmin: true } as never)
		if (company !== undefined) process.env.ESP_OWN_BILLING_COMPANY_ID = company
		await expect(f.service.overview(input, "actor")).resolves.toMatchObject({
			ownBillingAvailable: false,
		})
		await expect(
			f.service.overview({ ...input, ownBillingOnly: true } as never, "actor")
		).rejects.toMatchObject({ status: 403 })
	}
)

it.each(["staff", "client-workspace", "different-home"])(
	"rejects forged own-billing selection from %s",
	async kind => {
		const f = fixture()
		process.env.ESP_OWN_BILLING_COMPANY_ID = "company-a"
		f.home.isAdmin = kind !== "staff"
		jest.mocked(requireCompanyActor).mockResolvedValue({
			...actor,
			isAdmin: kind !== "staff",
			homeCompanyId: kind === "different-home" ? "company-b" : "company-a",
			isClientWorkspace: kind === "client-workspace",
		} as never)
		await expect(
			f.service.overview({ ...input, ownBillingOnly: true } as never, "actor")
		).rejects.toMatchObject({ status: 403 })
		expect(f.queries.some(query => query.sql.includes("WITH source AS MATERIALIZED"))).toBe(false)
	}
)

it("does not retain own-billing authority from a stale admin snapshot after home access is revoked", async () => {
	const f = fixture()
	process.env.ESP_OWN_BILLING_COMPANY_ID = "company-a"
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, isAdmin: true } as never)
	await expect(f.service.overview(input, "actor")).resolves.toMatchObject({
		ownBillingAvailable: false,
	})
	await expect(
		f.service.exportCsv({ ...input, ownBillingOnly: true } as never, "actor")
	).rejects.toMatchObject({ status: 403 })
})

it("uses the same issued own-billing company/branch/date predicates for overview and CSV", async () => {
	const f = fixture()
	process.env.ESP_OWN_BILLING_COMPANY_ID = "company-a"
	f.home.isAdmin = true
	jest.mocked(requireCompanyActor).mockResolvedValue({
		...actor,
		isAdmin: true,
		branchId: 2,
		workspaceBranchId: 2,
		homeCompanyId: "company-a",
	} as never)
	const filters = { ...input, ownBillingOnly: true } as never
	await f.service.overview(filters, "actor")
	const csv = await f.service.exportCsv(filters, "actor")
	const queries = f.queries.filter(query => query.sql.includes("WITH source AS MATERIALIZED"))
	expect(queries[0]!.sql).toBe(queries[1]!.sql)
	expect(queries[0]!.params.slice(0, -1)).toEqual(queries[1]!.params.slice(0, -1))
	expect(queries[0]!.sql).toContain("i.own_billing=true")
	expect(queries[0]!.sql).toContain("i.status::text <> 'draft'")
	expect(queries[0]!.sql).toContain("i.record_origin='system_issued'")
	expect(queries[0]!.sql).toContain("coalesce(to_jsonb(i)->>'manual_serial','')=''")
	expect(queries[0]!.params).toEqual(expect.arrayContaining(["company-a", 2, input.from, input.to]))
	expect(csv.fileName).toBe("invoice-report-own-billing-2026-12-01-to-2026-12-31.csv")
})

it("binds fresh company and assigned branch even when the actor snapshot claims another branch", async () => {
	const f = fixture()
	await f.service.overview(input, "actor")
	// PostgreSQL's physical admin column is camel-cased and must stay quoted.
	expect(f.queries[0]?.sql).toContain('"users"."isAdmin" AS "isAdmin"')
	expect(requireCompanyActor).toHaveBeenCalledWith("actor")
	expect(assertActionPageAccess).toHaveBeenCalledWith(
		expect.objectContaining({ companyId: "company-a", branchId: 2 }),
		{ routes: ["/accounting/sales-invoice"] },
		{}
	)
	expect(f.queries[0]!.params).toEqual(["actor", "company-a"])
	expect(f.queries[1]!.params).toEqual([2, "company-a"])
	expect(f.queries[2]!.params).toContain("company-a")
	expect(f.queries[2]!.params).toContain(2)
	expect(f.queries[2]!.params).not.toContain(999)
})

it("denies an out-of-branch filter before querying that branch or any invoices", async () => {
	const f = fixture()
	await expect(f.service.overview({ ...input, branchId: 77 }, "actor")).rejects.toBeInstanceOf(
		ForbiddenException
	)
	expect(f.queries).toHaveLength(1)
})

it("denies page grants before branch or invoice queries", async () => {
	const f = fixture()
	jest.mocked(assertActionPageAccess).mockRejectedValue(new ForbiddenException("No invoice grant"))
	await expect(f.service.overview(input, "actor")).rejects.toBeInstanceOf(ForbiddenException)
	expect(f.queries).toHaveLength(1)
})

it("uses explicitly authorized platform support workspace authority while rereading the fresh home user", async () => {
	jest.mocked(isPlatformAdministrator).mockReturnValue(true)
	const f = fixture()
	const selected = {
		...actor,
		companyId: "client-company",
		homeCompanyId: "home-company",
		isClientWorkspace: true,
		isAdmin: false,
		workspaceRole: "viewer" as const,
		branchId: null,
	}
	jest.mocked(requireCompanyActor).mockResolvedValue(selected as never)
	await runWorkspaceContext(async () => {
		bindWorkspaceActor(selected as never, actor as never, "session")
		await f.service.overview(input, "actor")
	})
	expect(f.queries[0]!.params).toEqual(["actor", "home-company"])
	expect(f.queries).toHaveLength(2)
	expect(f.queries[1]!.params).toContain("client-company")
	expect(f.queries[1]!.params).not.toContain("home-company")
})

it("shares every applied filter between overview and CSV, with literal wildcard search", async () => {
	const f = fixture()
	const filters = {
		...input,
		branchId: 2,
		status: "posted" as const,
		deliveryStatus: "sent" as const,
		search: "  A%_ ' buyer  ",
	}
	await f.service.overview(filters, "actor")
	await f.service.exportCsv(filters, "actor")
	const reports = f.queries.filter(query => query.sql.includes("WITH source AS MATERIALIZED"))
	expect(reports).toHaveLength(2)
	expect(reports[0]!.sql).toBe(reports[1]!.sql)
	expect(reports[0]!.params.slice(0, -1)).toEqual(reports[1]!.params.slice(0, -1))
	expect(reports[0]!.params.at(-1)).toBe(100)
	expect(reports[1]!.params.at(-1)).toBe(10_001)
	expect(reports[0]!.params).toEqual(
		expect.arrayContaining(["company-a", 2, "posted", "sent", "A%_ ' buyer", input.from, input.to])
	)
	expect(reports[0]!.sql).toContain("strpos(lower(concat_ws")
	expect(reports[0]!.sql).not.toContain("ILIKE")
})

it("keeps all-filtered totals independent of the 100-row preview limit", async () => {
	const f = fixture()
	f.data.rows = Array.from({ length: 100 }, (_, index) => reportRow({ id: index + 1 }))
	Object.assign(f.data.totals, {
		recordCount: "250",
		issuedCount: "250",
		originalInvoiced: "25000.00",
		credits: "7500.00",
		netInvoiced: "17500.00",
	})
	const report = await f.service.overview(input, "actor")
	expect(report).toMatchObject({
		rowLimit: 100,
		truncated: true,
		totals: { recordCount: 250, originalInvoiced: "25000.00", credits: "7500.00" },
	})
	expect(report.rows).toHaveLength(100)
	const query = f.queries.at(-1)!.sql
	expect(query).toContain("sum(original) FILTER (WHERE included)")
	expect(query.trim()).toMatch(/FROM figures$/)
})

it.each(["draft", "voided", "cancelled", "posted"])(
	"preserves the %s original face amount while excluding unadmitted sales figures and retaining real tender refunds",
	async status => {
		const f = fixture()
		f.data.rows = [
			reportRow({ status, includedInFinancials: false, postedTenderRefundAmount: "5.00" }),
		]
		Object.assign(f.data.totals, {
			issuedCount: "0",
			originalInvoiced: "0",
			credits: "0",
			netInvoiced: "0",
			outstanding: "0",
			tenderRefunds: "5.00",
		})
		const report = await f.service.overview(input, "actor")
		expect(report.rows[0]).toMatchObject({
			originalAmount: "100.00",
			includedInTotals: false,
			creditAmount: "0.00",
			netAmount: "0.00",
			outstanding: "0.00",
			tenderRefunds: "5.00",
		})
		expect(report.totals).toMatchObject({
			issuedCount: 0,
			originalInvoiced: "0.00",
			tenderRefunds: "5.00",
		})
	}
)

it("counts a posted credit memo once while showing its cash refund as tender only", async () => {
	const f = fixture()
	const report = await f.service.overview(input, "actor")
	expect(report.rows[0]).toMatchObject({
		originalAmount: "100.00",
		creditAmount: "30.00",
		netAmount: "70.00",
		tenderRefunds: "30.00",
	})
	const query = f.queries.at(-1)!.sql
	expect(query).toContain("FILTER (WHERE links.link_count=0)")
	expect(query).toContain("links.valid_count<>1")
	expect(query).toContain("f.refund_method::text <> 'credit'")
	expect(query).toContain("j.branch_id IS NOT DISTINCT FROM")
	expect(query).toContain("j.source_module='refund-transactions'")
})

it("preserves exact cents and does not expose a residual receivable for an applied CWT settlement", async () => {
	const f = fixture()
	f.data.rows = [
		reportRow({
			originalAmount: "90071992547409.91",
			postedCreditMemoAmount: "0.01",
			postedTenderRefundAmount: "0.01",
			outstandingAmount: "0",
		}),
	]
	Object.assign(f.data.totals, {
		originalInvoiced: "90071992547409.91",
		credits: "0.01",
		netInvoiced: "90071992547409.90",
		outstanding: "0",
		tenderRefunds: "0.01",
	})
	const report = await f.service.overview(input, "actor")
	expect(report.rows[0]).toMatchObject({ netAmount: "90071992547409.90", outstanding: "0.00" })
	expect(report.totals.netInvoiced).toBe("90071992547409.90")
	expect(f.queries.at(-1)!.sql).toContain(
		"greatest(original-credit_memos-standalone_refunds-settled,0)"
	)
})

it("fails review for corruption in any filtered row, including one outside the preview", async () => {
	const f = fixture()
	f.data.invalid = true
	await expect(f.service.overview(input, "actor")).rejects.toBeInstanceOf(ConflictException)
	await expect(f.service.exportCsv(input, "actor")).rejects.toThrow("need review")
})

it("does not clamp an overcredited row to a plausible zero balance", async () => {
	const f = fixture()
	f.data.rows = [reportRow({ postedCreditMemoAmount: "100.01" })]
	await expect(f.service.overview(input, "actor")).rejects.toThrow("need review")
})

it("exports RFC4180 text with formula-safe user labels and dates-only filenames", async () => {
	const f = fixture()
	f.data.rows = [
		reportRow({
			invoiceNo: '=HYPERLINK("bad")',
			branchName: "Branch, West",
			customerName: 'Buyer "A"\r\nOffice',
		}),
	]
	const output = await f.service.exportCsv(input, "actor")
	const body = Buffer.from(output.bodyBase64, "base64").toString("utf8")
	expect(output).toMatchObject({
		rowCount: 1,
		mimeType: "text/csv",
		fileName: "invoice-report-2026-12-01-to-2026-12-31.csv",
	})
	expect(body).toContain('"\'=HYPERLINK(""bad"")"')
	expect(body).toContain('"Branch, West"')
	expect(body).toContain('"Buyer ""A""\r\nOffice"')
	expect(body.startsWith("\uFEFFInvoice number,")).toBe(true)
	expect(body.endsWith("\r\n")).toBe(true)
	expect(body).toContain("SMTP tracking state")
	expect(body).toContain("Email sent") // owner, 2026-12-18: was "SMTP accepted"
	expect(body).toContain("Included in sales totals")
})

it("rejects over-limit CSV ranges rather than silently truncating", async () => {
	const f = fixture()
	f.data.totals.recordCount = "10001"
	await expect(f.service.exportCsv(input, "actor")).rejects.toThrow("limited to 10,000")
})

it("does not export an incomplete result even if the reported count is below the limit", async () => {
	const f = fixture()
	f.data.totals.recordCount = "2"
	await expect(f.service.exportCsv(input, "actor")).rejects.toThrow("incomplete")
})

it("compiles rejected-record matching correctly and scopes canonical evidence to the original source", async () => {
	const f = fixture()
	await f.service.overview(input, "actor")
	const query = f.queries.at(-1)!
	expect(query.params.filter(value => value === /^\s*\[REJECTED\]/i.source)).toHaveLength(3)
	expect(query.sql).toContain("i.record_origin='system_issued'")
	expect(query.sql).toContain("coalesce(to_jsonb(i)->>'manual_serial','')=''")
	expect(query.sql).toContain("j.status='Posted' AND j.source_module='sales-invoice'")
	expect(query.sql).toContain("j.source_document_id=s.id::text")
	expect(query.sql).toContain("d.company_id=i.company_id AND d.invoice_id=i.id")
	expect(query.sql).toContain("d.snapshot->'receipt'->>'companyId'=i.company_id")
	expect(query.sql).toContain("THEN nullif(issued.receipt->>'customerName','')")
	expect(query.sql).toContain("THEN nullif(issued.receipt->>'branchName','')")
})
