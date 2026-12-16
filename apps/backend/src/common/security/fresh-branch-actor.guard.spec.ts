import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { requireHomeActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { assertActionPageAccess } from "./page-access"
import { REQUIRED_PAGE_ACCESS } from "./require-any-page"
import { getWorkspaceActor, runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (value: unknown) => value }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: {
		id: "id",
		userId: "userId",
		expiresAt: "expiresAt",
		activeCompanyId: "activeCompanyId",
	},
}))
jest.mock("@repo/db/workspace-access", () =>
	jest.requireActual("../../../../../packages/db/src/workspace-access")
)
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("./page-access", () => ({
	assertActionPageAccess: jest.fn(),
	requirementApplies: jest.fn(() => true),
}))
function fixture({ admin = false, branch = "3" } = {}) {
	const companyId = "company-a"
	jest.mocked(requireHomeActor).mockResolvedValue({
		id: "staff",
		companyId,
		branchId: 3,
		isAdmin: admin,
		role: "accountant",
		mustChangePassword: false,
	} as never)
	const branchLookup = jest.fn(async (_params: unknown[]) => [{ id: 3 }])
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		if (query.sql.includes("FROM branches")) return branchLookup(query.params)
		expect(query.sql).toContain("FROM sessions s")
		expect(query.params).toEqual(["session", "staff"])
		return [
			{
				activeCompanyId: "legacy-client",
				effectiveCompanyId: companyId,
				homeCompanyId: companyId,
				homeRole: "accountant",
				homeIsAdmin: admin,
				homeId: companyId,
				homeType: "business",
				homeStatus: "active",
			},
		]
	})
	jest.mocked(createDBClient).mockReturnValue({
		execute,
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => [{ id: "session", activeCompanyId: "legacy-client" }],
				}),
			}),
		}),
	} as never)
	const request = {
		session: { user: { id: "staff" }, session: { id: "session" } },
		method: "GET",
		path: "/api/v1/sales-invoice-official-receipt/invoices",
		headers: {
			"x-workspace-branch-id": branch,
			"x-workspace-user-id": "staff",
			"x-workspace-company-id": companyId,
		},
	}
	const context = {
		getType: () => "http",
		getClass: () => ({}),
		getHandler: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	return {
		branchLookup,
		request,
		context,
		guard: new FreshActorGuard({
			getAllAndOverride: (key: string) =>
				key === REQUIRED_PAGE_ACCESS ? { routes: ["/accounting/sales-invoice"] } : false,
		} as unknown as Reflector),
	}
}
beforeEach(() => jest.clearAllMocks())
it("ignores an ordinary client old cross-company session and binds only own company branch", async () => {
	const f = fixture()
	await runWorkspaceContext(async () => {
		await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
		expect(getWorkspaceActor("staff")).toMatchObject({
			companyId: "company-a",
			homeCompanyId: "company-a",
			isClientWorkspace: false,
			branchId: 3,
			workspaceBranchId: 3,
		})
	})
	expect(f.branchLookup).toHaveBeenCalledWith([3, "company-a"])
	expect(assertActionPageAccess).toHaveBeenCalledWith(
		expect.objectContaining({ companyId: "company-a", branchId: 3 }),
		{ routes: ["/accounting/sales-invoice"] },
		f.request
	)
})
it("rejects another taxpayer workspace hint before granting invoice access", async () => {
	const f = fixture()
	f.request.headers["x-workspace-company-id"] = "company-b"
	await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
	expect(assertActionPageAccess).not.toHaveBeenCalled()
})
it("denies forged other-branch and All staff context before action authorization", async () => {
	for (const branch of ["4", "all", "3,4"]) {
		const f = fixture({ branch })
		await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
	}
	expect(assertActionPageAccess).not.toHaveBeenCalled()
})
it("allows admin All reads but validates owned active concrete selection", async () => {
	const f = fixture({ admin: true, branch: "all" })
	await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
	expect(f.branchLookup).not.toHaveBeenCalled()
	const selected = fixture({ admin: true, branch: "3" })
	await expect(selected.guard.canActivate(selected.context)).resolves.toBe(true)
	expect(selected.branchLookup).toHaveBeenCalledWith([3, "company-a"])
})
