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
	it("rejects an old session removed by administrative reset", async () => {
		const s = fixture()
		s.limit.mockResolvedValue([])
		await expect(s.guard.canActivate(s.context)).rejects.toThrow("session has expired")
	})
	it("loads authentication itself when Nest guard ordering has not set the session", async () => {
		const s = fixture({}, { session: undefined })
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(requireCurrentActor).toHaveBeenCalledWith("a", { allowPasswordChangeRequired: true })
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
})
