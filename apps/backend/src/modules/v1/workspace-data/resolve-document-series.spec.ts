import { ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import { GET } from "./resolve-document-series"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ birFunctional: true, branchSeries: true })),
}))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("@/common/security/workspace-context", () => ({ getWorkspaceActor: jest.fn() }))

const session = { user: { id: "staff" } }
const request = (type = "sales_invoice") =>
	new Request(`http://backend/api/v1/workspace-data/resolve-document-series?documentType=${type}`)
const companySeries = {
	id: 1,
	companyId: "company-a",
	documentType: "sales_invoice",
	prefix: "IGNORED-",
	startNo: 1,
	nextNo: 90,
	endNo: 1000,
	isActive: true,
	status: "active",
}
function fixture(branchId: number | null = 3) {
	const state = {
		branch: {
			id: branchId,
			companyId: "company-a",
			code: "001",
			name: "North",
			address: "North registered address",
			tinBranchSuffix: "00003",
			rdoCode: "001",
			isHeadOffice: false,
		},
		series: [
			{
				id: 8,
				companyId: "company-a",
				branchCode: "00001",
				documentType: "sales_invoice",
				prefix: "NORTH-",
				startNo: "10",
				nextNo: "15",
				endNo: "100",
				atpNo: "PAPER-ATP",
				ptuNo: "BRANCH-PTU",
				isActive: true,
			},
		],
		aliases: [{ id: branchId }],
	}
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async (query: unknown) => {
		const compiled = new PgDialect().sqlToQuery(query as never)
		queries.push(compiled)
		if (compiled.sql.includes("FROM branch_document_series")) return state.series
		if (compiled.sql.includes("FROM branches AS alias")) return state.aliases
		if (compiled.sql.includes("FROM branches")) return [state.branch]
		throw new Error("Unexpected database read")
	})
	const companyRead = jest.fn(async () => [companySeries])
	const db = {
		execute,
		select: () => ({
			from: () => ({ where: () => ({ orderBy: () => ({ limit: companyRead }) }) }),
		}),
	}
	jest.mocked(createDBClient).mockReturnValue(db as never)
	jest.mocked(getWorkspaceActor).mockReturnValue({ companyId: "company-a" } as never)
	jest.mocked(requireCompanyBranchScope).mockResolvedValue({
		companyId: "company-a",
		branchId,
		actor: { id: "staff", companyId: "company-a", branchId },
	} as never)
	return { state, execute, queries, companyRead }
}

beforeEach(() => jest.clearAllMocks())

it.each(["001", "00001"])(
	"returns the selected branch's exact series and registration for code %s",
	async code => {
		const f = fixture()
		f.state.branch.code = code
		const response = await GET(session, request())
		expect(response.status).toBe(200)
		expect(await response.json()).toMatchObject({
			series: {
				id: 8,
				companyId: "company-a",
				branchId: 3,
				branchCode: "001",
				branchName: "North",
				branchAddress: "North registered address",
				source: "branch",
				documentType: "sales_invoice",
				prefix: "NORTH-",
				startNo: 10,
				nextNo: 15,
				endNo: 100,
				atpNo: "PAPER-ATP",
				ptuNo: "BRANCH-PTU",
			},
		})
		expect(f.companyRead).not.toHaveBeenCalled()
		const seriesQuery = f.queries.find(query => query.sql.includes("FROM branch_document_series"))!
		expect(seriesQuery.params).toEqual(["company-a", "001", "00001", "sales_invoice"])
	}
)

it("returns 404 for missing branch series instead of borrowing the company's number", async () => {
	const f = fixture()
	f.state.series = []
	expect((await GET(session, request())).status).toBe(404)
	expect(f.companyRead).not.toHaveBeenCalled()
})

it("returns 409 for an exhausted branch counter without falling back", async () => {
	const f = fixture()
	f.state.series[0]!.nextNo = "101"
	expect((await GET(session, request())).status).toBe(409)
	expect(f.companyRead).not.toHaveBeenCalled()
})

it("requests the exact commercial document type without a sales/invoice fallback", async () => {
	const f = fixture()
	f.state.series = []
	expect((await GET(session, request("commercial_invoice"))).status).toBe(404)
	const query = f.queries.find(row => row.sql.includes("FROM branch_document_series"))!
	expect(query.params).toEqual(["company-a", "001", "00001", "commercial_invoice"])
	expect(f.companyRead).not.toHaveBeenCalled()
})

it("returns 409 for ambiguous active series aliases", async () => {
	const f = fixture()
	f.state.series.push({ ...f.state.series[0]!, id: 9, branchCode: "001" })
	expect((await GET(session, request())).status).toBe(409)
	expect(f.companyRead).not.toHaveBeenCalled()
})

it("returns 409 for branch aliases that could expose another branch's counter", async () => {
	const f = fixture()
	f.state.aliases.push({ id: 4 })
	expect((await GET(session, request())).status).toBe(409)
	expect(f.queries.some(row => row.sql.includes("FROM branch_document_series"))).toBe(false)
})

it("preserves the company-series path for concrete head office, with its branch ID", async () => {
	const f = fixture(1)
	f.state.branch.code = "000"
	f.state.branch.isHeadOffice = true
	const response = await GET(session, request())
	expect(response.status).toBe(200)
	expect(await response.json()).toMatchObject({
		series: { id: 1, branchId: 1, prefix: "", nextNo: 90 },
	})
	expect(f.companyRead).toHaveBeenCalledTimes(1)
})

it("retains legacy company resolution for verified Admin All and non-invoice reads", async () => {
	for (const [branch, type] of [
		[null, "sales_invoice"],
		[3, "payment_receipt"],
	] as const) {
		const f = fixture(branch)
		const response = await GET(session, request(type))
		expect(response.status).toBe(200)
		expect(await response.json()).toMatchObject({ series: { prefix: "IGNORED-" } })
		expect(f.companyRead).toHaveBeenCalledTimes(1)
		expect(f.execute).not.toHaveBeenCalled()
	}
})

it("preserves branch authorization failures rather than masking them as database errors", async () => {
	const f = fixture()
	jest
		.mocked(requireCompanyBranchScope)
		.mockRejectedValue(new ForbiddenException("Branch access denied"))
	const response = await GET(session, request())
	expect(response.status).toBe(403)
	expect(f.companyRead).not.toHaveBeenCalled()
	expect(f.execute).not.toHaveBeenCalled()
})
