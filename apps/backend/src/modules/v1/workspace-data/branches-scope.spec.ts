import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"
import { schemaCapability } from "@repo/db/schema-capability"

import { requireCompanyActor, type CurrentActor } from "@/common/security/actor-policy"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import { GET, POST } from "./branches"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema-capability", () => ({ schemaCapability: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@/common/security/workspace-context", () => ({ getWorkspaceActor: jest.fn() }))

const session = { user: { id: "staff" } }
const dialect = new PgDialect()
const actor = (changes: Partial<CurrentActor> = {}) =>
	({
		id: "staff",
		companyId: "company-a",
		homeCompanyId: "company-a",
		role: "accountant",
		isAdmin: false,
		branchId: 3,
		...changes,
	}) as CurrentActor & { companyId: string }

function fixture(user = actor(), branchSeries = true) {
	const statements: Array<{ sql: string; params: unknown[] }> = []
	const execute = jest.fn(async (query: unknown) => {
		const statement = dialect.sqlToQuery(query as never)
		statements.push(statement)
		if (statement.sql.includes("FROM branches b"))
			return [{ id: 3, code: "00003", name: "North", status: "active", terminalCount: "0" }]
		if (statement.sql.includes("SELECT id FROM branches")) return [{ id: 3 }]
		throw new Error("Unexpected database operation")
	})
	jest.mocked(createDBClient).mockReturnValue({ execute } as never)
	jest.mocked(getWorkspaceActor).mockReturnValue(user as never)
	jest.mocked(requireCompanyActor).mockResolvedValue(user)
	jest.mocked(schemaCapability).mockResolvedValue({ branchSeries } as never)
	return { execute, statements }
}

describe("prepared branch directory scope", () => {
	beforeEach(() => jest.resetAllMocks())

	it.each([true, false])(
		"limits staff to their assigned branch (series capability %s)",
		async ready => {
			const { statements } = fixture(actor(), ready)
			const response = await GET(session)
			expect(response.status).toBe(200)
			expect(await response.json()).toMatchObject({
				actorBranchId: 3,
				records: [{ id: "3", name: "North" }],
			})
			const listing = statements.find(statement => statement.sql.includes("FROM branches b"))!
			expect(listing.sql).toContain("AND b.id=")
			expect(listing.params).toEqual(["company-a", 3])
		}
	)

	it("limits a concrete admin selection while preserving company-wide All reads", async () => {
		for (const selected of [3, null]) {
			const { statements } = fixture(actor({ isAdmin: true, workspaceBranchId: selected }))
			const response = await GET(session)
			expect(response.status).toBe(200)
			expect(await response.json()).toMatchObject({ actorBranchId: selected })
			const listing = statements.find(statement => statement.sql.includes("FROM branches b"))!
			expect(listing.params).toEqual(selected === null ? ["company-a"] : ["company-a", 3])
		}
	})

	it("rejects staff requesting All before reading the directory", async () => {
		const { execute } = fixture(actor({ workspaceBranchId: null }))
		const response = await GET(session)
		expect(response.status).toBe(403)
		expect(execute).not.toHaveBeenCalled()
		expect(schemaCapability).not.toHaveBeenCalled()
	})

	it("rejects a foreign or inactive selected branch before reading the directory", async () => {
		const { execute, statements } = fixture(actor({ isAdmin: true, workspaceBranchId: 4 }))
		execute.mockResolvedValueOnce([])
		const response = await GET(session)
		expect(response.status).toBe(403)
		expect(statements.some(statement => statement.sql.includes("FROM branches b"))).toBe(false)
		expect(schemaCapability).not.toHaveBeenCalled()
	})

	it("does not let a staff accounting writer change branch configuration through the legacy endpoint", async () => {
		const { execute } = fixture()
		const response = await POST(
			session,
			new Request("http://localhost/api/v1/branches", { method: "POST", body: "{}" })
		)
		expect(response.status).toBe(403)
		expect(await response.json()).toMatchObject({
			message: "Company administrator access is required to change branches.",
		})
		expect(execute).not.toHaveBeenCalled()
		expect(schemaCapability).not.toHaveBeenCalled()
	})
})
