import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { requireHomeActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"
import { getWorkspaceActor, runWorkspaceContext } from "./workspace-context"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (value: unknown) => value }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class extends Error {},
}))
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireHomeActor: jest.fn(),
}))
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))

const savedGrants = process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
const savedPlatform = process.env.PLATFORM_ADMIN_USER_IDS
function fixture(path = "/bir-monitoring/companies", method = "GET", publicRoute = false) {
	process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = JSON.stringify([
		{ userId: "officer-1", companyIds: ["company-a"] },
	])
	process.env.PLATFORM_ADMIN_USER_IDS = ""
	const actor = {
		id: "officer-1",
		name: "Officer",
		email: "officer@example.test",
		companyId: null as string | null,
		branchId: null,
		role: "accountant",
		isAdmin: false,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
	}
	jest.mocked(requireHomeActor).mockResolvedValue(actor as never)
	jest.mocked(resolveWorkspaceAccess).mockResolvedValue({
		companyId: null,
		role: "accountant",
		isAdmin: false,
		isClientWorkspace: false,
	} as never)
	const activeSession = { id: "session-1", activeCompanyId: null as string | null }
	const execute = jest.fn(async () => ({ rows: [actor] }))
	const sessions = jest.fn(async () => [activeSession])
	jest.mocked(createDBClient).mockReturnValue({
		execute,
		select: () => ({ from: () => ({ where: () => ({ limit: sessions }) }) }),
	} as never)
	const request: Record<string, any> = {
		method,
		path: `/api/v1${path}`,
		headers: {},
		session: { user: { id: actor.id }, session: { id: activeSession.id } },
	}
	const context = {
		getType: () => "http",
		getClass: () => ({}),
		getHandler: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	const reflector = {
		getAllAndOverride: (key: string) => (key === "PUBLIC" ? publicRoute : undefined),
	} as unknown as Reflector
	return {
		actor,
		activeSession,
		request,
		execute,
		sessions,
		context,
		guard: new FreshActorGuard(reflector),
	}
}
afterEach(() => {
	if (savedGrants === undefined) delete process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
	else process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = savedGrants
	if (savedPlatform === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
	else process.env.PLATFORM_ADMIN_USER_IDS = savedPlatform
	jest.clearAllMocks()
})

it.each([
	"companies",
	"records",
	"export",
	"credit-memo-pdf",
	"issued-invoice",
	"operational-filings",
	"operational-filing",
])("admits only the officer GET %s without resolving a taxpayer workspace", async route => {
	const f = fixture(`/bir-monitoring/${route}`)
	await runWorkspaceContext(async () => {
		await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
		expect(getWorkspaceActor("officer-1")).toMatchObject({
			companyId: null,
			branchId: null,
			isAdmin: false,
		})
	})
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	expect(f.execute).toHaveBeenCalledTimes(1)
	expect(f.request.user.companyId).toBeNull()
})

it("admits only the JSON acknowledgment write for a dedicated officer", async () => {
	const f = fixture("/bir-monitoring/operational-filing-acknowledgment", "POST")
	f.request.headers["content-type"] = "application/json; charset=UTF-8"
	await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	expect(f.execute).toHaveBeenCalledTimes(1)
})

it.each([undefined, "text/plain", "application/x-www-form-urlencoded", "application/jsonp"])(
	"rejects an acknowledgment without the required JSON media type (%s)",
	async contentType => {
		const f = fixture("/bir-monitoring/operational-filing-acknowledgment", "POST")
		f.request.headers["content-type"] = contentType
		await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
		expect(f.execute).not.toHaveBeenCalled()
	}
)

it.each([
	["/bir-monitoring/records", "POST"],
	["/bir-monitoring/export", "HEAD"],
	["/bir-monitoring/credit-memo-pdf", "POST"],
	["/bir-monitoring/credit-memo-pdf/1", "GET"],
	["/bir-monitoring/issued-invoice", "POST"],
	["/bir-monitoring/issued-invoice/1", "GET"],
	["/bir-monitoring/operational-filings", "POST"],
	["/bir-monitoring/operational-filing", "POST"],
	["/bir-monitoring/operational-filing-acknowledgment", "GET"],
	["/bir-monitoring/operational-filing-acknowledgment/1", "POST"],
	["/bir-monitoring/records/1", "GET"],
	["/bir-monitoring", "GET"],
	["/client-workspaces", "GET"],
	["/sales-invoice-official-receipt/invoices", "GET"],
])(
	"denies unsupported or taxpayer request %s %s for the dedicated officer",
	async (path, method) => {
		const f = fixture(path, method)
		f.request.headers["content-type"] = "application/json"
		await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
		expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	}
)

it.each(["x-workspace-company-id", "x-workspace-user-id", "x-workspace-branch-id"])(
	"rejects workspace hint %s before any monitoring authority is bound",
	async key => {
		const f = fixture()
		f.request.headers[key] = key === "x-workspace-branch-id" ? "all" : "company-a"
		await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
		expect(f.request.currentActor).toBeUndefined()
	}
)

it("rejects a previously selected taxpayer company in the live officer session", async () => {
	const f = fixture()
	f.activeSession.activeCompanyId = "company-a"
	await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 403 })
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
})

it("rejects a revoked session before the officer grant is used", async () => {
	const f = fixture()
	f.sessions.mockResolvedValueOnce([])
	await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 401 })
	expect(f.execute).not.toHaveBeenCalled()
})

it("requires authentication even if monitoring was accidentally marked public", async () => {
	const f = fixture("/bir-monitoring/records", "GET", true)
	f.request.session = null
	await expect(f.guard.canActivate(f.context)).rejects.toMatchObject({ status: 401 })
})

it("keeps the officer's own password-change route available without taxpayer projection", async () => {
	const f = fixture("/users/officer-1/reset-password", "POST")
	f.actor.mustChangePassword = true
	await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
	expect(resolveWorkspaceAccess).not.toHaveBeenCalled()
	expect(f.request.currentActor.companyId).toBeNull()
})

it("preserves normal taxpayer workspace resolution for nonofficer accounts", async () => {
	const f = fixture("/sales-invoice-official-receipt/invoices")
	process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = JSON.stringify([
		{ userId: "another-officer", companyIds: ["company-a"] },
	])
	f.actor.companyId = "company-a"
	jest.mocked(resolveWorkspaceAccess).mockResolvedValueOnce({
		companyId: "company-a",
		role: "accountant",
		isAdmin: false,
		isClientWorkspace: false,
	} as never)
	await expect(f.guard.canActivate(f.context)).resolves.toBe(true)
	expect(resolveWorkspaceAccess).toHaveBeenCalledTimes(1)
})
