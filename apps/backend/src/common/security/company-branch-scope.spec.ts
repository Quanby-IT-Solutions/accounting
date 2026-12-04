import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor, type CurrentActor } from "./actor-policy"
import {
	assertRecordBranch,
	parseWorkspaceBranchHeader,
	requireCompanyBranchScope,
	resolveCompanyBranchScope,
} from "./company-branch-scope"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
const actor = (changes: Partial<CurrentActor> = {}): CurrentActor & { companyId: string } =>
	({
		id: "staff",
		companyId: "company-a",
		homeCompanyId: "company-a",
		role: "accountant",
		isAdmin: false,
		branchId: 3,
		name: "Staff",
		email: "staff@example.test",
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
		...changes,
	}) as CurrentActor & { companyId: string }
const db = () => ({
	execute: jest.fn(async (_query: unknown): Promise<Array<{ id: number }>> => [{ id: 3 }]),
})
describe("single-company branch authority", () => {
	it.each(["0", "-1", "1,2", "3.0", "03", " 3", ["3"], "2147483648", "invented"])(
		"rejects malformed header %j",
		value => {
			expect(() => parseWorkspaceBranchHeader(value)).toThrow(/branch workspace/)
		}
	)
	it("distinguishes unselected, All and a concrete positive ID", () => {
		expect(parseWorkspaceBranchHeader(undefined)).toBeUndefined()
		expect(parseWorkspaceBranchHeader("all")).toBeNull()
		expect(parseWorkspaceBranchHeader("3")).toBe(3)
	})
	it("forces staff to the fresh assigned branch even without a filter or header", async () => {
		const client = db()
		const scope = await resolveCompanyBranchScope(actor(), {}, client as never)
		expect(scope.branchId).toBe(3)
		const query = new PgDialect().sqlToQuery(client.execute.mock.calls[0]![0] as never)
		expect(query.params).toEqual([3, "company-a"])
		expect(query.sql).toContain("is_active=true AND status='active'")
	})
	it.each([
		{ workspaceBranchId: null },
		{ workspaceBranchId: 4 },
		{ branchId: null },
		{ branchId: undefined },
	])("denies staff escalation %j before branch reads", async changes => {
		const client = db()
		await expect(
			resolveCompanyBranchScope(actor(changes), {}, client as never)
		).rejects.toMatchObject({ status: 403 })
		expect(client.execute).not.toHaveBeenCalled()
	})
	it("does not let an input branch override assignment or selected admin context", async () => {
		for (const user of [actor(), actor({ isAdmin: true, workspaceBranchId: 3 })])
			await expect(
				resolveCompanyBranchScope(user, { requestedBranchId: 4 }, db() as never)
			).rejects.toMatchObject({ status: 403 })
	})
	it("permits admin All reads and explicit owned-branch creation without changing assignment", async () => {
		const user = actor({ isAdmin: true, branchId: null, workspaceBranchId: null })
		expect((await resolveCompanyBranchScope(user, {}, db() as never)).branchId).toBeNull()
		expect(
			(
				await resolveCompanyBranchScope(
					user,
					{ write: true, requestedBranchId: 3, requireConcrete: true },
					db() as never
				)
			).branchId
		).toBe(3)
		expect(user.branchId).toBeNull()
		await expect(
			resolveCompanyBranchScope(user, { write: true, requireConcrete: true }, db() as never)
		).rejects.toThrow(/Select an issuing branch/)
	})
	it("rejects inactive or foreign branches for a company admin", async () => {
		const client = db()
		client.execute.mockResolvedValue([])
		await expect(
			resolveCompanyBranchScope(actor({ isAdmin: true, workspaceBranchId: 3 }), {}, client as never)
		).rejects.toMatchObject({ status: 403 })
	})
	it("validates a firm administrator's branch inside the selected seller", async () => {
		const client = db()
		const user = actor({
			companyId: "seller",
			homeCompanyId: "firm",
			isFirmAdmin: true,
			isAdmin: true,
			isClientWorkspace: true,
			workspaceRole: "administrator",
			branchId: null,
		})
		await resolveCompanyBranchScope(user, { requestedBranchId: 3 }, client as never)
		expect(new PgDialect().sqlToQuery(client.execute.mock.calls[0]![0] as never).params).toEqual([
			3,
			"seller",
		])
	})
	it("does not promote ordinary client admin authority into another company", async () => {
		await expect(
			resolveCompanyBranchScope(actor({ isAdmin: true, homeCompanyId: "other" }), {}, db() as never)
		).rejects.toMatchObject({ status: 403 })
	})
	it("checks record company and branch while permitting admin All existing-record actions", () => {
		expect(() =>
			assertRecordBranch(
				{ companyId: "company-a", branchId: 3 },
				{ companyId: "company-a", branchId: 4 }
			)
		).toThrow(/not found/)
		expect(() =>
			assertRecordBranch(
				{ companyId: "company-a", branchId: null },
				{ companyId: "company-b", branchId: 3 }
			)
		).toThrow(/not found/)
		expect(() =>
			assertRecordBranch(
				{ companyId: "company-a", branchId: null },
				{ companyId: "company-a", branchId: 4 }
			)
		).not.toThrow()
	})
	it("requires current company authority before resolving selection", async () => {
		jest.mocked(requireCompanyActor).mockResolvedValue(actor())
		await expect(requireCompanyBranchScope("staff", {}, db() as never)).resolves.toMatchObject({
			companyId: "company-a",
			branchId: 3,
		})
		expect(requireCompanyActor).toHaveBeenCalledWith("staff")
	})
})
