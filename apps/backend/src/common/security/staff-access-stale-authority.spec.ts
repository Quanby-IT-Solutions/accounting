// SET-10: after a grant or branch change, neither an old session nor an old
// grant held by the caller authorizes a later call (M23, G08, P15).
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

const INVOICE = "/accounting/sales-invoice"

/** What the database holds now; the request still carries what it once held. */
const stored = { sessions: ["session-a"], grants: [INVOICE] }

function database() {
	jest.mocked(createDBClient).mockReturnValue({
		select: (selection: { routePath?: unknown }) => ({
			from: () => ({
				where: selection.routePath
					? async () => stored.grants.map(routePath => ({ routePath }))
					: () => ({ limit: async () => stored.sessions.map(id => ({ id })) }),
			}),
		}),
	} as never)
}

function call(options: {
	actor?: Record<string, unknown>
	workspaceRole?: "viewer" | null
	handler?: () => void
	method?: string
	path?: string
	body?: unknown
	metadata?: unknown
}) {
	jest.mocked(requireHomeActor).mockResolvedValue({
		id: "a",
		companyId: "company-a",
		role: "accountant",
		isAdmin: false,
		mustChangePassword: false,
		...options.actor,
	} as never)
	jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
		companyId: input.homeCompanyId ?? null,
		homeCompanyId: input.homeCompanyId ?? null,
		role: input.homeRole,
		isAdmin: options.workspaceRole === "viewer" ? false : input.homeIsAdmin,
		isClientWorkspace: Boolean(options.workspaceRole),
		workspaceRole: options.workspaceRole ?? null,
		isFirmAdmin: false,
		isReadOnlyWorkspace: options.workspaceRole === "viewer",
	}))
	// A cached session still claims the page it used to have.
	const session = {
		user: { id: "a", allowedRoutes: [INVOICE] },
		session: { id: "session-a" },
	}
	jest.mocked(getAuth).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	} as never)
	database()
	const request = {
		method: options.method ?? "POST",
		path: options.path ?? "/api/v1/sales-invoice-official-receipt/invoices",
		body: options.body ?? {},
		headers: {},
		session,
	}
	const target = options.handler ?? (() => undefined)
	const context = {
		getType: () => "http",
		getHandler: () => target,
		getClass: () => UsersController,
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	const reflector = {
		getAllAndOverride: (key: string) => {
			if (options.handler) return Reflect.getMetadata(key, target)
			return key === REQUIRED_PAGE_ACCESS ? { routes: [INVOICE] } : false
		},
	} as unknown as Reflector
	return new FreshActorGuard(reflector).canActivate(context)
}

beforeEach(() => {
	stored.sessions = ["session-a"]
	stored.grants = [INVOICE]
	jest.mocked(recordWorkspaceAudit).mockClear()
})

describe("SET-10 stale authority", () => {
	it("allows the call while the grant is stored", async () => {
		await expect(call({})).resolves.toBe(true)
	})

	it("answers 401 to a session the change ended", async () => {
		stored.sessions = []
		await expect(call({})).rejects.toMatchObject({ status: 401 })
	})

	it("ignores a cached grant that is no longer stored", async () => {
		stored.grants = ["/dashboard"]
		await expect(call({})).rejects.toMatchObject({ status: 403 })
	})
})

describe("SET-10 forced access change", () => {
	const forced = {
		handler: (UsersController.prototype as any).updateUser as () => void,
		method: "PATCH",
		path: "/api/v1/users/b",
		body: { allowedRoutes: ["/dashboard", INVOICE], branchId: 12 },
	}

	it.each([
		["an accountant", {}, "administrator_required"],
		[
			"a read-only workspace",
			{ actor: { role: "super_administrator", isAdmin: true }, workspaceRole: "viewer" as const },
			"read_only_workspace",
		],
	])("is a 403 for %s and audited once", async (_name, options, reason) => {
		await expect(call({ ...forced, ...options })).rejects.toMatchObject({ status: 403 })
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, forced.handler)).toBeDefined()
		expect(jest.mocked(recordWorkspaceAudit).mock.calls).toHaveLength(1)
		expect(jest.mocked(recordWorkspaceAudit).mock.calls[0]?.[1]).toMatchObject({
			module: "setup",
			entityName: "Staff account",
			newValues: { outcome: "denied", status: 403, reason },
		})
	})
})
