import { ExecutionContext } from "@nestjs/common"
import { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"

import { requireCurrentActor } from "./actor-policy"
import { FreshActorGuard } from "./fresh-actor.guard"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: { id: "id", userId: "userId", expiresAt: "expiresAt" },
}))
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireCurrentActor: jest.fn(),
	isPlatformAdministrator: () => false,
}))

const actor = { id: "a", companyId: "company-a", isAdmin: true, mustChangePassword: false }
function fixture(overrides = {}, requestOverrides: Record<string, unknown> = {}) {
	;(requireCurrentActor as jest.Mock).mockResolvedValue({ ...actor, ...overrides })
	const session = { user: { id: "a", role: "super_administrator" }, session: { id: "session-a" } }
	;(getAuth as jest.Mock).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	})
	const limit = jest.fn().mockResolvedValue([{ id: "session-a" }])
	;(createDBClient as jest.Mock).mockReturnValue({
		select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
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
		guard: new FreshActorGuard({ getAllAndOverride: () => false } as unknown as Reflector),
		context,
		request,
		limit,
	}
}

describe("fresh session state guard", () => {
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
		expect(requireCurrentActor).toHaveBeenCalledWith("b", { allowPasswordChangeRequired: true })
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
		expect(requireCurrentActor).toHaveBeenCalledWith("a", { allowPasswordChangeRequired: true })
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
