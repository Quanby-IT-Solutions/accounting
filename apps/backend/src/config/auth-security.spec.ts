import { ForbiddenException, UnauthorizedException } from "@nestjs/common"

import { getAuth } from "@repo/auth"

import { requireCurrentActor } from "@/common/security/actor-policy"

import { setupBetterAuth } from "./auth.config"

const handler = jest.fn()
jest.mock("better-auth/node", () => ({
	fromNodeHeaders: (headers: unknown) => headers,
	toNodeHandler: () => handler,
}))
jest.mock("better-auth/api", () => ({ APIError: class extends Error {} }))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn(), AUTH_BASE_PATH: "/auth" }))
jest.mock("@/common/security/actor-policy", () => ({ requireCurrentActor: jest.fn() }))
jest.mock("@/config/api-versions.config", () => ({ getVersionKeys: () => ["v1"] }))
jest.mock("@/utils/openapi", () => ({ generateBetterAuthSchema: jest.fn() }))

function fixture(path = "/api/v1/auth/two-factor/enable") {
	let middleware: any
	const http = {
		use: (value: unknown) => {
			middleware = value
		},
		get: jest.fn(),
	}
	setupBetterAuth({ getHttpAdapter: () => ({ getInstance: () => http }) } as any)
	const getSession = jest.fn().mockResolvedValue({ user: { id: "a" } })
	;(getAuth as jest.Mock).mockReturnValue({ api: { getSession } })
	;(requireCurrentActor as jest.Mock).mockResolvedValue({ id: "a" })
	const request = { url: path, headers: {} }
	const response: any = { setHeader: jest.fn(), end: jest.fn() }
	const next = jest.fn()
	return { run: () => middleware(request, response, next), request, response, next, getSession }
}
beforeEach(() => handler.mockClear())

describe("raw Better Auth current account checks", () => {
	it("rejects an old authenticated cookie for a suspended account", async () => {
		const s = fixture()
		;(requireCurrentActor as jest.Mock).mockRejectedValue(new UnauthorizedException("Unavailable"))
		await s.run()
		expect(s.response.statusCode).toBe(401)
		expect(handler).not.toHaveBeenCalled()
	})
	it("does not consume session renewal before the browser auth handler can return its cookie", async () => {
		const s = fixture("/api/v1/auth/get-session")
		await s.run()
		expect(s.getSession).toHaveBeenCalledWith({ headers: {}, query: { disableRefresh: true } })
		expect(s.request.url).toBe("/auth/get-session")
		expect(handler).toHaveBeenCalled()
	})
	it("preserves required-password authorization failures as forbidden", async () => {
		const s = fixture()
		;(requireCurrentActor as jest.Mock).mockRejectedValue(
			new ForbiddenException("Change your password before continuing")
		)
		await s.run()
		expect(s.response.statusCode).toBe(403)
		expect(JSON.parse(s.response.end.mock.calls[0][0])).toEqual({
			message: "Change your password before continuing",
		})
		expect(handler).not.toHaveBeenCalled()
	})
	it.each(["session", "actor"])(
		"returns a retryable service failure for a transient %s lookup error without clearing cookies",
		async lookup => {
			const s = fixture("/api/v1/auth/get-session")
			const unavailable = new Error("Temporary database connection failure")
			if (lookup === "session") s.getSession.mockRejectedValue(unavailable)
			else (requireCurrentActor as jest.Mock).mockRejectedValue(unavailable)
			await s.run()
			expect(s.response.statusCode).toBe(503)
			expect(JSON.parse(s.response.end.mock.calls[0][0])).toEqual({
				message: "Session verification is temporarily unavailable. Please try again.",
			})
			expect(s.response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
			expect(
				s.response.setHeader.mock.calls.some(([name]: [string]) => name === "Set-Cookie")
			).toBe(false)
			expect(handler).not.toHaveBeenCalled()
		}
	)
	it("permits only session inspection while a forced password change is pending", async () => {
		const s = fixture("/api/v1/auth/get-session")
		await s.run()
		expect(requireCurrentActor).toHaveBeenCalledWith("a", { allowPasswordChangeRequired: true })
		expect(handler).toHaveBeenCalled()
	})
	it("does not accidentally claim similarly prefixed application routes", async () => {
		const s = fixture("/api/v1/authentication")
		await s.run()
		expect(s.next).toHaveBeenCalled()
		expect(handler).not.toHaveBeenCalled()
	})
	it("allows sign-out when a suspended account needs to clear its browser cookie", async () => {
		const s = fixture("/api/v1/auth/sign-out")
		await s.run()
		expect(s.getSession).not.toHaveBeenCalled()
		expect(handler).toHaveBeenCalled()
	})
})
