import { UnauthorizedException, type ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"

import { FreshActorGuard } from "./fresh-actor.guard"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({ sessions: {}, userPageAccess: {} }))
jest.mock("@repo/db/workspace-access", () => ({
	resolveWorkspaceAccess: jest.fn(),
	WorkspaceAccessError: class WorkspaceAccessError extends Error {},
}))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/app-routes")
)
jest.mock("./page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("./actor-policy", () => ({
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))

/** The shape of Better Auth's APIError for a refused session (no ESM import needed). */
function authError(statusCode: number, status: string) {
	return Object.assign(new Error("Your session is unavailable."), { statusCode, status })
}

function guardFor(getSession: jest.Mock) {
	;(getAuth as jest.Mock).mockReturnValue({ api: { getSession } })
	const request = { method: "GET", path: "/api/v1/branch-workspaces", headers: { cookie: "x" } }
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	const reflector = { getAllAndOverride: () => false } as unknown as Reflector
	return { guard: new FreshActorGuard(reflector), context }
}

describe("FreshActorGuard: a session Better Auth refuses (FND-3)", () => {
	it("answers 401, not 500, when the account behind the cookie is suspended or locked", async () => {
		const { guard, context } = guardFor(jest.fn().mockRejectedValue(authError(401, "UNAUTHORIZED")))
		await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException)
	})

	it("recognises the refusal by its status name too", async () => {
		const error = Object.assign(new Error("refused"), { status: "UNAUTHORIZED" })
		const { guard, context } = guardFor(jest.fn().mockRejectedValue(error))
		await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException)
	})

	it("leaves any other failure alone", async () => {
		const failure = new Error("database unavailable")
		const { guard, context } = guardFor(jest.fn().mockRejectedValue(failure))
		await expect(guard.canActivate(context)).rejects.toBe(failure)
	})

	it("still lets a request without a session through to the route's own check", async () => {
		const { guard, context } = guardFor(jest.fn().mockResolvedValue(null))
		await expect(guard.canActivate(context)).resolves.toBe(true)
	})
})
