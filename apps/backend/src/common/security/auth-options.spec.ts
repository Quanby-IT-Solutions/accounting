import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createContext, runInContext } from "node:vm"
import ts from "typescript"

/** Evaluate the actual shared options with mail, database and Better Auth replaced by inert adapters. */
function options(
	environment: Record<string, string> = {},
	actor: unknown = { isSuspended: false, lockedAt: null }
) {
	const exports: Record<string, any> = {}
	let captured: any
	let smtp: any
	const updates: Record<string, unknown>[] = []
	const events: Record<string, unknown>[] = []
	const limit = jest
		.fn()
		.mockImplementation(async () => (actor ? [{ ...(actor as Record<string, unknown>) }] : []))
	const db = {
		select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
		update: () => ({
			set: (values: Record<string, unknown>) => ({
				where: async () => {
					updates.push(values)
					if (actor && typeof actor === "object") Object.assign(actor, values)
				},
			}),
		}),
		insert: () => ({
			values: async (value: Record<string, unknown>) => events.push(value),
		}),
	}
	const apiError = class extends Error {
		constructor(
			readonly status: string,
			readonly body: { message: string; code?: string }
		) {
			super(body.message)
		}
	}
	const modules: Record<string, unknown> = {
		"@t3-oss/env-core": { createEnv: (value: any) => value.runtimeEnv },
		"better-auth": {
			betterAuth: (value: any) => {
				captured = value
				return { options: value }
			},
		},
		"better-auth/adapters/drizzle": { drizzleAdapter: () => () => ({}) },
		"better-auth/api": {
			APIError: apiError,
			createAuthMiddleware: (callback: unknown) => callback,
		},
		"better-auth/plugins": {
			twoFactor: (value: unknown) => ({ name: "two-factor", options: value }),
			openAPI: () => ({}),
		},
		"@repo/db/client": { createDBClient: () => db },
		"@repo/db/schema": { users: { id: "id", email: "email" } },
		"nodemailer": {
			createTransport: (value: any) => {
				smtp = value
				return { sendMail: jest.fn() }
			},
		},
	}
	const context = createContext({
		module: { exports },
		exports,
		process: { env: environment, cwd: () => "/tmp" },
		require: (name: string) => (name in modules ? modules[name] : require(name)),
	})
	const source = readFileSync(
		resolve(__dirname, "../../../../../packages/auth/src/config.ts"),
		"utf8"
	)
	const output = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	runInContext(output, context)
	exports.createAuth()
	return { captured, smtp, updates, events, apiError }
}

function loginActor(overrides: Record<string, unknown> = {}) {
	return {
		id: "owner",
		email: "owner@example.test",
		name: "Company Owner",
		role: "super_administrator",
		isSuspended: false,
		lockedAt: null,
		failedLoginCount: 0,
		...overrides,
	}
}

function loginContext(returned: unknown) {
	return {
		path: "/sign-in/email",
		body: { email: "owner@example.test" },
		context: { returned },
	}
}

describe("shared authentication containment", () => {
	it("blocks every uninvited user-creation path and implicit account linking", async () => {
		const { captured } = options()
		expect(captured.emailAndPassword.disableSignUp).toBe(true)
		expect(captured.socialProviders.google.disableSignUp).toBe(true)
		expect(captured.socialProviders.google.disableImplicitSignUp).toBe(true)
		expect(captured.account.accountLinking.enabled).toBe(false)
		await expect(
			captured.databaseHooks.user.create.before({ role: "super_administrator" })
		).resolves.toBe(false)
		expect(captured.user.additionalFields.role.defaultValue).toBeUndefined()
		expect(captured.user.additionalFields.isAdmin).toMatchObject({
			input: false,
			defaultValue: false,
		})
		expect(captured.user.additionalFields.companyId.input).toBe(false)
	})
	it("prevents alternate auth endpoints bypassing authorized password/session policy", () => {
		const { captured } = options()
		expect(captured.disabledPaths).toEqual(
			expect.arrayContaining([
				"/change-password",
				"/set-password",
				"/request-password-reset",
				"/reset-password",
				"/link-social",
			])
		)
	})
	it.each([
		undefined,
		{ isSuspended: true, lockedAt: null },
		{ isSuspended: false, lockedAt: new Date() },
	])("rejects unavailable accounts before OAuth or password session creation", async actor => {
		const { captured } = options({}, actor ?? null)
		await expect(captured.databaseHooks.session.create.before({ userId: "a" })).rejects.toThrow(
			"Invalid username"
		)
	})
	it("never supplies a fallback mail account or password", async () => {
		const { captured, smtp } = options()
		expect(smtp.auth).toEqual({ user: undefined, pass: undefined })
		const otp = captured.plugins.find((plugin: any) => plugin.name === "two-factor").options
			.otpOptions
		await expect(
			otp.sendOTP({ user: { email: "a@example.test" }, otp: "123456" }, {})
		).rejects.toThrow("configure EMAIL_USER")
	})
	it("normalizes configured trusted origins without trusting extra origins", () => {
		const { captured } = options({
			BETTER_AUTH_TRUSTED_ORIGINS: " http://localhost:3001, , https://accounting.example.test ,\n",
		})
		expect(captured.trustedOrigins).toEqual([
			"http://localhost:3001",
			"https://accounting.example.test",
		])
	})
	it.each([
		["FORBIDDEN", "INVALID_ORIGIN"],
		["FORBIDDEN", "MISSING_OR_NULL_ORIGIN"],
		["FORBIDDEN", "CROSS_SITE_NAVIGATION_LOGIN_BLOCKED"],
		["UNAUTHORIZED", "FAILED_TO_CREATE_SESSION"],
		["BAD_REQUEST", "INVALID_EMAIL"],
		["TOO_MANY_REQUESTS", "TOO_MANY_REQUESTS"],
		["INTERNAL_SERVER_ERROR", "SERVICE_UNAVAILABLE"],
	])("preserves %s %s without counting it as an incorrect password", async (status, code) => {
		const actor = loginActor({ failedLoginCount: 2 })
		const { captured, updates, events, apiError } = options({}, actor)
		const failure = new apiError(status, { code, message: "Operational failure" })
		const ctx = loginContext(failure)
		await captured.hooks.after(ctx)
		expect(ctx.context.returned).toBe(failure)
		expect(updates).toEqual([])
		expect(events).toEqual([])
		expect(actor.failedLoginCount).toBe(2)
		expect(actor.lockedAt).toBeNull()
	})
	it("retains three-attempt lockout and generic responses for incorrect credentials", async () => {
		const actor = loginActor()
		const { captured, updates, events, apiError } = options({}, actor)
		for (let attempt = 1; attempt <= 3; attempt++) {
			const ctx = loginContext(
				new apiError("UNAUTHORIZED", {
					code: "INVALID_EMAIL_OR_PASSWORD",
					message: "Credential mismatch",
				})
			)
			await captured.hooks.after(ctx)
			expect(ctx.context.returned).toMatchObject({
				body: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid username and/or password" },
			})
			expect(actor.failedLoginCount).toBe(attempt)
			expect(Boolean(actor.lockedAt)).toBe(attempt === 3)
		}
		expect(updates).toHaveLength(3)
		expect(events.filter(event => event.eventType === "failed_login")).toHaveLength(3)
		expect(events.filter(event => event.eventType === "account_locked")).toHaveLength(1)
		await expect(captured.hooks.before(loginContext(undefined))).rejects.toThrow(
			"Invalid username and/or password"
		)
		expect(updates).toHaveLength(3)
	})
	it("resets prior incorrect-password attempts only after a successful sign-in", async () => {
		const actor = loginActor({ failedLoginCount: 2 })
		const { captured, updates, events } = options({}, actor)
		await captured.hooks.after(loginContext({ user: { id: actor.id } }))
		expect(updates).toHaveLength(1)
		expect(actor.failedLoginCount).toBe(0)
		expect(actor.lockedAt).toBeNull()
		expect(events).toEqual([
			expect.objectContaining({ userId: actor.id, eventType: "successful_login" }),
		])
	})
	it("does not increment failures for unknown users or unavailable accounts", async () => {
		for (const actor of [
			null,
			loginActor({ lockedAt: new Date() }),
			loginActor({ isSuspended: true }),
		]) {
			const { captured, updates, events, apiError } = options({}, actor)
			const ctx = loginContext(
				new apiError("UNAUTHORIZED", {
					code: "INVALID_EMAIL_OR_PASSWORD",
					message: "Credential mismatch",
				})
			)
			await captured.hooks.after(ctx)
			expect(updates).toEqual([])
			expect(events).toEqual([expect.objectContaining({ eventType: "failed_login" })])
		}
	})
})
