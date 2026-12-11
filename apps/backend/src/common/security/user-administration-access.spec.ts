// SET-9 (G08, P15): forced users.create and users.update are refused and audited.
import "reflect-metadata"

import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import { UsersController } from "../../modules/v1/users/users.controller"
import { requireHomeActor } from "./actor-policy"
import { AUDIT_PAGE_DENIAL } from "./audit-page-denial"
import { FreshActorGuard } from "./fresh-actor.guard"
import { REQUIRED_PAGE_ACCESS } from "./require-any-page"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: { id: "id", userId: "userId", expiresAt: "expiresAt" },
	userPageAccess: { userId: "userId", routePath: "routePath" },
}))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/app-routes")
)
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@repo/db/workspace-access", () => ({
	...jest.requireActual("../../../../../packages/db/src/workspace-access"),
	resolveWorkspaceAccess: jest.fn(),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
// The controller is loaded for its decorators only.
jest.mock("../../modules/v1/users/users.service", () => ({ UsersService: class {} }))
jest.mock("@/config/api-versions.config", () => ({ v1: { users: {} } }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn(), ORPCError: class extends Error {} }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => undefined,
	Session: () => () => undefined,
}))

const USER_PAGE = "/accounting/user-management"

type Setup = {
	actor?: Record<string, unknown>
	workspaceRole?: "viewer" | "administrator" | "accountant" | null
	method?: string
	path?: string
	body?: unknown
	grants?: string[]
	handler?: "createUser" | "updateUser"
}

function fixture({
	actor,
	workspaceRole = null,
	method = "POST",
	path = "/api/v1/users",
	body = {},
	grants = [],
	handler = "createUser",
}: Setup) {
	jest.mocked(requireHomeActor).mockResolvedValue({
		id: "a",
		companyId: "company-a",
		role: "super_administrator",
		isAdmin: true,
		mustChangePassword: false,
		...actor,
	} as never)
	jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
		companyId: input.homeCompanyId ?? null,
		homeCompanyId: input.homeCompanyId ?? null,
		role: input.homeRole,
		isAdmin: workspaceRole === "viewer" ? false : input.homeIsAdmin,
		isClientWorkspace: workspaceRole !== null,
		workspaceRole,
		isFirmAdmin: false,
		isReadOnlyWorkspace: workspaceRole === "viewer",
	}))
	const session = { user: { id: "a" }, session: { id: "session-a" } }
	jest.mocked(getAuth).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	} as never)
	jest.mocked(createDBClient).mockReturnValue({
		select: (selection: { routePath?: unknown }) => ({
			from: () => ({
				where: selection.routePath
					? async () => grants.map(routePath => ({ routePath }))
					: () => ({ limit: async () => [{ id: "session-a" }] }),
			}),
		}),
	} as never)
	const request = { method, path, body, headers: {}, session }
	const target = (UsersController.prototype as any)[handler]
	const context = {
		getType: () => "http",
		getHandler: () => target,
		getClass: () => UsersController,
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	const reflector = {
		getAllAndOverride: (key: string) =>
			key === REQUIRED_PAGE_ACCESS || key === AUDIT_PAGE_DENIAL
				? Reflect.getMetadata(key, target)
				: false,
	} as unknown as Reflector
	return { run: () => new FreshActorGuard(reflector).canActivate(context) }
}

const audited = () => jest.mocked(recordWorkspaceAudit).mock.calls.map(call => call[1])

const staff = { role: "accountant", isAdmin: false }
const writes: Pick<Setup, "method" | "path" | "handler" | "body">[] = [
	{ handler: "createUser", method: "POST", path: "/api/v1/users", body: { name: "x" } },
	{ handler: "updateUser", method: "PATCH", path: "/api/v1/users/b", body: { name: "x" } },
]

beforeEach(() => jest.mocked(recordWorkspaceAudit).mockClear())

describe.each(writes)("SET-9 $handler", write => {
	const expectDenied = (reason?: string) => {
		expect(audited()).toHaveLength(1)
		expect(audited()[0]).toMatchObject({
			module: "setup",
			entityName: "Staff account",
			newValues: {
				outcome: "denied",
				status: 403,
				path: write.path,
				requiredPages: [USER_PAGE],
				...(reason ? { reason } : {}),
			},
		})
	}

	it("refuses and audits a read-only workspace", async () => {
		await expect(fixture({ ...write, workspaceRole: "viewer" }).run()).rejects.toMatchObject({
			status: 403,
		})
		expectDenied("read_only_workspace")
	})

	it("refuses and audits an accountant", async () => {
		await expect(fixture({ ...write, actor: staff }).run()).rejects.toMatchObject({
			status: 403,
		})
		expectDenied("administrator_required")
	})

	it("refuses and audits a user without write authority", async () => {
		await expect(
			fixture({ ...write, actor: { isAdmin: false }, grants: [USER_PAGE] }).run()
		).rejects.toMatchObject({ status: 403 })
		expectDenied("read_only_company_access")
	})

	it("lets the company Admin through without an audit row", async () => {
		await expect(fixture(write).run()).resolves.toBe(true)
		expect(audited()).toHaveLength(0)
	})
})

describe("SET-9 own profile", () => {
	const own = { handler: "updateUser", method: "PATCH", path: "/api/v1/users/a" } as const

	it("stays open to an accountant editing their own name", async () => {
		await expect(fixture({ ...own, actor: staff, body: { name: "Me" } }).run()).resolves.toBe(
			true
		)
		expect(audited()).toHaveLength(0)
	})

	it("refuses and audits a non-admin with the page grant changing their own role", async () => {
		await expect(
			fixture({
				...own,
				actor: { isAdmin: false },
				grants: [USER_PAGE],
				body: { role: "accountant" },
			}).run()
		).rejects.toMatchObject({ status: 403 })
		expect(audited()[0]).toMatchObject({ newValues: { reason: "administrator_required" } })
	})

	it("refuses and audits an accountant changing their own role", async () => {
		await expect(
			fixture({ ...own, actor: staff, body: { role: "super_administrator" } }).run()
		).rejects.toMatchObject({ status: 403 })
		expect(audited()).toHaveLength(1)
	})
})
