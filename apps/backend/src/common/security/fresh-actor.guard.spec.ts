import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"
import { isAppRoutePath, normalizeAllowedRoutes } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import { isPlatformAdministrator, requireHomeActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { REQUIRED_PAGE_ACCESS, type PageAccessRequirement } from "./require-any-page"
import { getWorkspaceActor, runWorkspaceContext } from "./workspace-context"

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

const actor = { id: "a", companyId: "company-a", isAdmin: true, mustChangePassword: false }
function fixture(
	overrides = {},
	requestOverrides: Record<string, unknown> = {},
	requiredPages?: PageAccessRequirement,
	grants: string[] = []
) {
	;(requireHomeActor as jest.Mock).mockResolvedValue({ ...actor, ...overrides })
	jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
		companyId: input.homeCompanyId ?? null,
		homeCompanyId: input.homeCompanyId ?? null,
		role: input.homeRole,
		isAdmin: input.homeIsAdmin,
		isClientWorkspace: false,
		workspaceRole: null,
		isFirmAdmin: false,
		isReadOnlyWorkspace: false,
	}))
	const session = { user: { id: "a", role: "super_administrator" }, session: { id: "session-a" } }
	;(getAuth as jest.Mock).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	})
	const limit = jest.fn().mockResolvedValue([{ id: "session-a" }])
	const loadGrants = jest.fn(async () => grants.map(routePath => ({ routePath })))
	;(createDBClient as jest.Mock).mockReturnValue({
		select: (selection: { routePath?: unknown }) => ({
			from: () => ({
				where: selection.routePath ? loadGrants : () => ({ limit }),
			}),
		}),
	})
	const request: any = {
		method: "POST",
		path: "/api/v1/sales-invoice-official-receipt",
		headers: {},
		session,
		...requestOverrides,
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as ExecutionContext
	return {
		guard: new FreshActorGuard({
			getAllAndOverride: (key: string) => (key === REQUIRED_PAGE_ACCESS ? requiredPages : false),
		} as unknown as Reflector),
		context,
		request,
		limit,
		loadGrants,
	}
}

afterEach(() => {
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
})

describe("explicit accounting action page grants", () => {
	const accountant = { role: "accountant", isAdmin: false }
	it("excludes retired CAS tax pages from assignable and normalized invoicing grants", () => {
		expect(isAppRoutePath("/accounting/bir-reports")).toBe(false)
		expect(normalizeAllowedRoutes(["/accounting/bir-reports", "/accounting/bir-forms"])).toEqual([
			"/dashboard",
		])
	})
	it.each(["/accounting/sales-invoice", "/accounting/receipt-template"] as const)(
		"rejects a dashboard-only Accountant's %s mutation",
		async page => {
			const s = fixture(accountant, {}, { routes: [page] }, ["/dashboard"])
			await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
			expect(s.request.currentActor).toBeUndefined()
		}
	)
	it("does not grant customer invoice print events through the supplier Payments page", async () => {
		for (const grant of [
			"/accounting/payments",
			"/accounting/receipts",
			"/accounting/sales-invoice",
		]) {
			const s = fixture(
				accountant,
				{ method: "POST", path: "/api/v1/sales-invoice-official-receipt/invoices/1/print-events" },
				{ routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] },
				[grant]
			)
			if (grant === "/accounting/sales-invoice")
				await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			else await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		}
	})
	it("checks each requested setup module rather than accepting any setup page", async () => {
		for (const source of ["body", "params"] as const) {
			const s = fixture(
				accountant,
				{ [source]: { module: "tax" } },
				{ setupField: "module", source },
				["/accounting/chart-of-accounts"]
			)
			await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		}
		const allowed = fixture(
			accountant,
			{ body: { step: "tax" } },
			{ setupField: "step", source: "body" },
			["/accounting/tax-configuration"]
		)
		await expect(allowed.guard.canActivate(allowed.context)).resolves.toBe(true)
	})
	it.each([undefined, "invented", "constructor", "__proto__", [], { module: "tax" }])(
		"rejects unknown or malformed setup selectors: %j",
		async module => {
			const s = fixture(
				accountant,
				{ body: { module } },
				{ setupField: "module", source: "body" },
				["/accounting/tax-configuration"]
			)
			await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
			expect(s.loadGrants).not.toHaveBeenCalled()
		}
	)
	it("does not accept an injected company-administration grant for an Accountant", async () => {
		const s = fixture(
			accountant,
			{ body: { step: "company" } },
			{ setupField: "step", source: "body" },
			["/accounting/company-profile"]
		)
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
	})
	it("allows invoice-only customer creation without enabling directory edits", async () => {
		for (const mode of ["create", "edit", undefined]) {
			const s = fixture(accountant, { body: { mode } }, { customerMutation: true }, [
				"/accounting/sales-invoice",
			])
			if (mode === "create") await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			else await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		}
	})
	it("checks current grants again after an administrator revokes a page", async () => {
		const grants = ["/accounting/sales-invoice"]
		const s = fixture(accountant, {}, { routes: ["/accounting/sales-invoice"] }, grants)
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		grants.length = 0
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		expect(s.loadGrants).toHaveBeenCalledTimes(2)
	})
	it("preserves verified Admin and explicit platform authority without looking up page grants", async () => {
		for (const platform of [false, true]) {
			jest.mocked(isPlatformAdministrator).mockReturnValue(platform)
			const s = fixture(
				{ ...accountant, isAdmin: !platform },
				{},
				{ routes: ["/accounting/sales-invoice"] }
			)
			await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			expect(s.loadGrants).not.toHaveBeenCalled()
		}
	})
	it("denies a company administrator a setup selector without an active page", async () => {
		const s = fixture(
			{},
			{ body: { module: "accounts" } },
			{ setupField: "module", source: "body" }
		)
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
	})
	it("retains shared GET lookup access without applying an implicit page policy", async () => {
		const s = fixture(accountant, { method: "GET", path: "/api/v1/setup/module-records" })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(s.loadGrants).not.toHaveBeenCalled()
	})
	it("preserves key-only integration authentication but never trusts a browser's key header", async () => {
		const requirement = { routes: ["/accounting/sales-invoice"] } as const
		const anonymous = fixture({}, { session: null }, requirement)
		await expect(anonymous.guard.canActivate(anonymous.context)).resolves.toBe(true)
		expect(anonymous.loadGrants).not.toHaveBeenCalled()
		const browser = fixture(
			accountant,
			{ headers: { "x-qlegal-api-key": "unverified-key" } },
			requirement
		)
		await expect(browser.guard.canActivate(browser.context)).rejects.toMatchObject({ status: 403 })
	})
})

describe("fresh session state guard", () => {
	// Managed-company projection is retained only for explicitly authorized platform support.
	const clientAccess = (workspaceRole: "administrator" | "accountant" | "viewer") => {
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		return {
			companyId: "client-a",
			homeCompanyId: "company-a",
			role:
				workspaceRole === "accountant" ? ("accountant" as const) : ("super_administrator" as const),
			isAdmin: workspaceRole === "administrator",
			isClientWorkspace: true,
			workspaceRole,
			isFirmAdmin: false,
			isReadOnlyWorkspace: workspaceRole === "viewer",
		}
	}
	it("binds the persisted client workspace and clears the home branch", async () => {
		const s = fixture(
			{ branchId: 99 },
			{
				method: "GET",
				headers: { "x-workspace-company-id": "client-a", "x-workspace-user-id": "a" },
			}
		)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("accountant"))
		await runWorkspaceContext(async () => {
			await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			expect(getWorkspaceActor("a")).toMatchObject({
				companyId: "client-a",
				homeCompanyId: "company-a",
				branchId: null,
				workspaceRole: "accountant",
			})
		})
	})
	it("rejects a stale home tab after the session selects a client", async () => {
		const s = fixture(
			{},
			{
				method: "GET",
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
			}
		)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("administrator"))
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("Workspace changed")
	})
	it("binds workspace management to the automatically resolved sole client instead of an old saved selection", async () => {
		const s = fixture(
			{},
			{
				method: "GET",
				path: "/api/v1/client-workspaces",
				headers: { "x-workspace-company-id": "client-a", "x-workspace-user-id": "a" },
			}
		)
		s.limit.mockResolvedValue([{ id: "session-a", activeCompanyId: "old-client" }])
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("accountant"))
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		s.request.headers["x-workspace-company-id"] = "old-client"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("Workspace changed")
	})
	it("denies viewer writes before platform-admin bypass but permits explicit workspace recovery", async () => {
		const s = fixture()
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("viewer"))
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
		s.request.path = "/api/v1/client-workspaces/switch"
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
	})
	it("permits a viewer's personal notice acknowledgment only with a matching workspace binding", async () => {
		const s = fixture(
			{},
			{
				path: "/api/v1/service-notices/12/acknowledge",
				headers: { "x-workspace-company-id": "client-a", "x-workspace-user-id": "a" },
			}
		)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("viewer"))
		jest.mocked(isPlatformAdministrator).mockReturnValue(false)
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		s.request.headers["x-workspace-company-id"] = "company-a"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("Workspace changed")
		s.request.headers = {}
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it.each([
		{ method: "PATCH", path: "/api/v1/service-notices/12/acknowledge" },
		{ method: "POST", path: "/api/v1/service-notices/0/acknowledge" },
		{ method: "POST", path: "/api/v1/service-notices/12/withdraw" },
		{ method: "POST", path: "/api/v1/service-notices" },
	])("keeps other notice writes unavailable to viewers: %j", async request => {
		const s = fixture(
			{},
			{
				...request,
				headers: { "x-workspace-company-id": "client-a", "x-workspace-user-id": "a" },
			}
		)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("viewer"))
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it.each(["/upload/single", "/upload/multiple"])(
		"allows a client viewer's personal signature upload at %s with the selected workspace binding",
		async path => {
			const s = fixture(
				{},
				{
					path: `/api/v1${path}`,
					query: { folder: "signatures" },
					headers: { "x-workspace-company-id": "client-a", "x-workspace-user-id": "a" },
				}
			)
			jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("viewer"))
			await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			s.request.query.folder = "attachments"
			await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
			s.request.query.folder = "signatures"
			s.request.headers["x-workspace-company-id"] = "company-a"
			await expect(s.guard.canActivate(s.context)).rejects.toThrow("Workspace changed")
		}
	)
	it.each([
		{ method: "PUT", path: "/api/v1/upload/single", query: { folder: "signatures" } },
		{ path: "/api/v1/upload/other", query: { folder: "signatures" } },
		{ path: "/api/v1/upload/single", query: { folder: ["signatures"] } },
		{ path: "/api/v1/upload/single", body: { folder: "signatures" } },
	])("does not extend personal signature permission to other uploads: %j", async request => {
		const s = fixture({}, request)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("viewer"))
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it("uses client membership grants without inheriting or requiring the home page list", async () => {
		const s = fixture({}, {}, { routes: ["/accounting/sales-invoice"] }, [])
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(clientAccess("accountant"))
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(s.loadGrants).not.toHaveBeenCalled()
	})
	it("fails closed after revocation and allows only home-authorized workspace management", async () => {
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		const s = fixture({}, { method: "GET" })
		jest
			.mocked(resolveWorkspaceAccess)
			.mockRejectedValue(new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED"))
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("no longer available")
		s.request.path = "/api/v1/client-workspaces"
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
	})
	it.each(["GET", "POST"])("accepts matching workspace bindings for %s requests", async method => {
		const s = fixture(
			{},
			{
				method,
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
			}
		)
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(s.request.currentActor).toMatchObject({ id: "a", companyId: "company-a" })
	})
	it("rejects queued work after the actor has been reassigned to another company", async () => {
		const s = fixture(
			{ companyId: "company-b" },
			{
				method: "GET",
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
			}
		)
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({
			status: 403,
			message: "Workspace changed. Reload before continuing.",
		})
		expect(s.request.currentActor).toBeUndefined()
	})
	it("rejects an old user's queued work when the browser session has switched users", async () => {
		const s = fixture(
			{ id: "b" },
			{
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
				session: { user: { id: "b" }, session: { id: "session-b" } },
			}
		)
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		expect(requireHomeActor).toHaveBeenCalledWith("b", { allowPasswordChangeRequired: true })
		expect(s.request.currentActor).toBeUndefined()
	})
	it.each([
		{ "x-workspace-company-id": "company-a" },
		{ "x-workspace-user-id": "a" },
		{ "x-workspace-company-id": ["company-a"], "x-workspace-user-id": "a" },
		{ "x-workspace-company-id": "company-a", "x-workspace-user-id": ["a", "a"] },
		{ "x-workspace-company-id": "", "x-workspace-user-id": "a" },
		{ "x-workspace-company-id": "company-a ", "x-workspace-user-id": "a" },
		{ "x-workspace-company-id": "company-a", "x-workspace-user-id": "a,a" },
		{ "x-workspace-company-id": "company-a", "x-workspace-user-id": "a\n" },
		{ "x-workspace-company-id": "a".repeat(513), "x-workspace-user-id": "a" },
		{ "x-workspace-company-id": 1, "x-workspace-user-id": "a" },
	])("rejects malformed or partial workspace bindings: %j", async headers => {
		const s = fixture({}, { headers })
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({
			status: 403,
			message: "Workspace changed. Reload before continuing.",
		})
	})
	it("keeps optional authentication unchanged without hints and rejects anonymous bound requests", async () => {
		const anonymous = fixture({}, { session: null })
		await expect(anonymous.guard.canActivate(anonymous.context)).resolves.toBe(true)
		const bound = fixture(
			{},
			{
				session: null,
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
			}
		)
		await expect(bound.guard.canActivate(bound.context)).rejects.toMatchObject({ status: 403 })
	})
	it("does not treat matching binding hints as write authorization", async () => {
		const s = fixture(
			{ isAdmin: false },
			{
				headers: { "x-workspace-company-id": "company-a", "x-workspace-user-id": "a" },
			}
		)
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it("rejects an old session removed by administrative reset", async () => {
		const s = fixture()
		s.limit.mockResolvedValue([])
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("session has expired")
	})
	it("loads authentication itself when Nest guard ordering has not set the session", async () => {
		const s = fixture({}, { session: undefined })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(requireHomeActor).toHaveBeenCalledWith("a", { allowPasswordChangeRequired: true })
		expect(getAuth().api.getSession).toHaveBeenCalledWith({
			headers: {},
			query: { disableRefresh: true },
		})
	})
	it("blocks business APIs until the required password change", async () => {
		const s = fixture({ mustChangePassword: true })
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("Change your password")
		s.request.path = "/api/v1/users/a/reset-password"
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
	})
	it("preserves forced self-password recovery after access to the selected client is revoked", async () => {
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		const s = fixture({ mustChangePassword: true }, { path: "/api/v1/users/a/reset-password" })
		jest
			.mocked(resolveWorkspaceAccess)
			.mockRejectedValue(new WorkspaceAccessError("WORKSPACE_ACCESS_DENIED"))
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		s.request.path = "/api/v1/users/b/reset-password"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("no longer available")
		s.request.path = "/api/v1/client-workspaces/switch"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("Change your password")
	})
	it("blocks read-only account mutations while preserving self password changes", async () => {
		const s = fixture({ isAdmin: false })
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
		s.request.path = "/api/v1/users/a/reset-password"
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		s.request.path = "/api/v1/users/b/reset-password"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it("permits a company Accountant to save accounting work, but not manage another user", async () => {
		const s = fixture({ role: "accountant", isAdmin: false })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		s.request.path = "/api/v1/users"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("user management")
		s.request.path = "/api/v1/users/b"
		s.request.method = "PATCH"
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("user management")
		s.request.path = "/api/v1/users/a"
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
	})
	it("does not grant an unassigned Accountant business writes", async () => {
		const s = fixture({ role: "accountant", isAdmin: false, companyId: null })
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("read-only")
	})
	it("allows a new company owner to create the initial company before assignment", async () => {
		const s = fixture(
			{ role: "super_administrator", isAdmin: true, companyId: null },
			{ path: "/api/v1/setup/skip-step" }
		)
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
	})
})
