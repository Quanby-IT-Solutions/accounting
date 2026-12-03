import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { requireHomeActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { assertActionPageAccess } from "./page-access"
import { getWorkspaceActor, runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (value: unknown) => value }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: { id: "id", userId: "userId", expiresAt: "expiresAt" },
}))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class extends Error {},
}))
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))
function fixture({ admin = false, branch = "3" } = {}) {
	jest.mocked(requireHomeActor).mockResolvedValue({
		id: "staff",
		companyId: "company-a",
		branchId: 3,
		isAdmin: admin,
		role: "accountant",
		mustChangePassword: false,
	} as never)
	const execute = jest.fn(async () => [{ id: 3 }])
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
			"x-workspace-company-id": "company-a",
		},
	}
	const context = {
		getType: () => "http",
		getClass: () => ({}),
		getHandler: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	return {
		execute,
		request,
		context,
		guard: new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector),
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
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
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
	expect(f.execute).not.toHaveBeenCalled()
	const selected = fixture({ admin: true, branch: "3" })
	await expect(selected.guard.canActivate(selected.context)).resolves.toBe(true)
	expect(selected.execute).toHaveBeenCalledTimes(1)
})
