import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createContext, runInContext } from "node:vm"
import ts from "typescript"

import { PRODUCT_NAME } from "@repo/contracts/product-identity"

import * as deployment from "../../../../../packages/auth/src/deployment"

/** Evaluate the actual shared options with mail, database and Better Auth replaced by inert adapters. */
function options(
	environment: Record<string, string> = {},
	actor: unknown = { isSuspended: false, lockedAt: null },
	cwd = "/tmp"
) {
	const exports: Record<string, any> = {}
	let captured: any
	let smtp: any
	const updates: Record<string, unknown>[] = []
	const events: Record<string, unknown>[] = []
	const expiredCookies: unknown[] = []
	const mailMessages: Record<string, any>[] = []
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
		"./deployment.js": deployment,
		"./workspace-session.js": { workspaceSessionPlugin: () => ({ id: "custom-session" }) },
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
		"better-auth/cookies": {
			expireCookie: (_ctx: unknown, cookie: unknown) => expiredCookies.push(cookie),
		},
		"better-auth/plugins": {
			twoFactor: (value: unknown) => ({ name: "two-factor", options: value }),
			openAPI: () => ({}),
		},
		"@repo/db/client": { createDBClient: () => db },
		"@repo/db/schema": {
			users: { id: "id", email: "email" },
			auditLogs: { id: "id" },
			securityEvents: {},
			sessions: {},
			accounts: {},
			twoFactors: {},
			verifications: {},
		},
		"nodemailer": {
			createTransport: (value: any) => {
				smtp = value
				return {
					sendMail: jest.fn(async (message: Record<string, any>) => {
						mailMessages.push(message)
						return { messageId: "mocked" }
					}),
				}
			},
		},
	}
	const context = createContext({
		module: { exports },
		exports,
		process: { env: environment, cwd: () => cwd },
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
	return { captured, smtp, updates, events, apiError, expiredCookies, mailMessages }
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
	it("keeps the app name and TOTP issuer while branding security email as invoices.ph", async () => {
		const webDirectory = resolve(__dirname, "../../../../../apps/web")
		const { captured, mailMessages } = options(
			{ EMAIL_USER: "security@example.test", EMAIL_PASS: "synthetic-test-only" },
			undefined,
			webDirectory
		)
		expect(captured.appName).toBe(PRODUCT_NAME)
		const plugin = captured.plugins.find((value: any) => value.name === "two-factor")
		expect(plugin.options.issuer).toBe(PRODUCT_NAME)
		await plugin.options.otpOptions.sendOTP(
			{ user: { name: "Test User", email: "buyer@example.test" }, otp: "123456" },
			{ body: { purpose: "login" } }
		)
		expect(mailMessages).toHaveLength(1)
		expect(mailMessages[0]).toMatchObject({
			from: '"invoices.ph" <security@example.test>',
			subject: "invoices.ph - Login Verification Code",
			attachments: [
				{
					filename: "invoices-ph-logo.png",
					cid: "invoices-ph-logo",
					path: resolve(webDirectory, "public/brand/invoices-ph-horizontal-email.png"),
				},
			],
		})
		expect(existsSync(mailMessages[0]!.attachments[0].path)).toBe(true)
		expect(mailMessages[0]!.html.split("invoices.ph — Version 1")).toHaveLength(2)
		expect(mailMessages[0]!.html).toContain('src="cid:invoices-ph-logo"')
		expect(captured.advanced.cookiePrefix).toBe("quanby-accounting")
	})

	it("permits remembered sessions for thirty inactive days while reserving renewal for browser POST responses", () => {
		const { captured } = options()
		expect(captured.session).toMatchObject({
			cookieCache: { enabled: false },
			deferSessionRefresh: true,
			updateAge: 5 * 60,
			expiresIn: 30 * 24 * 60 * 60,
		})
	})
	it("exempts only session verification while preserving credential throttling", () => {
		const { captured } = options()
		expect(captured.rateLimit).toEqual({
			enabled: true,
			window: 60,
			max: 60,
			customRules: {
				"/sign-in/email": { window: 60, max: 10 },
				"/get-session": false,
			},
		})
	})
	it("renews the database and browser cookie together after server-side validation reads", () => {
		const { captured } = options()
		// Exercise the installed ESM Better Auth runtime outside Jest with an isolated
		// in-memory adapter. This never uses the application's database or credentials.
		const script = `
			import assert from "node:assert/strict";
			import { createRequire } from "node:module";
			import { pathToFileURL } from "node:url";
			const require = createRequire(process.cwd() + "/package.json");
			const { betterAuth } = await import(pathToFileURL(require.resolve("better-auth")));
			const { memoryAdapter } = await import(pathToFileURL(require.resolve("better-auth/adapters/memory")));
			const sessionPolicy = ${JSON.stringify(captured.session)};
			const rateLimit = ${JSON.stringify(captured.rateLimit)};
			const storage = { user: [], session: [], account: [], verification: [] };
			const auth = betterAuth({
				baseURL: "http://localhost:39001",
				basePath: "/auth",
				secret: "synthetic-session-refresh-regression-secret",
				database: memoryAdapter(storage),
				emailAndPassword: { enabled: true },
				session: sessionPolicy,
				rateLimit,
			});
			const origin = "http://localhost:39001";
			// RSC reads often have no client IP. They must not exhaust a shared
			// session bucket during setup navigation or simultaneous browser tabs.
			for (let index = 0; index < 65; index++) {
				const lookup = await auth.handler(new Request(origin + "/auth/get-session"));
				assert.equal(lookup.status, 200);
				assert.equal(await lookup.json(), null);
			}
			// Invalid credential payloads still consume the sign-in budget.
			for (let index = 0; index < 11; index++) {
				const attempt = await auth.handler(new Request(origin + "/auth/sign-in/email", {
					method: "POST",
					headers: { "content-type": "application/json", origin },
					body: JSON.stringify({ email: "invalid", password: "" }),
				}));
				assert.equal(attempt.status, index < 10 ? 400 : 429);
			}
			const signup = await auth.handler(new Request(origin + "/auth/sign-up/email", {
				method: "POST",
				headers: { "content-type": "application/json", origin },
				body: JSON.stringify({ name: "Synthetic Owner", email: "owner@example.test", password: "SyntheticPass123!" }),
			}));
			assert.equal(signup.status, 200);
			const cookie = signup.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
			assert.ok(cookie);
			assert.equal(storage.session.length, 1);
			const dueExpiry = Date.now() + (sessionPolicy.expiresIn - sessionPolicy.updateAge) * 1000 - 1000;
			storage.session[0].expiresAt = new Date(dueExpiry);
			const headers = new Headers({ cookie, origin });
			// Nest guards and SSR inspect GET without being able to forward cookies.
			await auth.api.getSession({ headers });
			await auth.api.getSession({ headers, query: { disableRefresh: true } });
			assert.equal(storage.session[0].expiresAt.getTime(), dueExpiry);
			const inspect = await auth.handler(new Request(origin + "/auth/get-session", { headers }));
			assert.equal((await inspect.json()).needsRefresh, true);
			assert.equal(inspect.headers.get("set-cookie"), null);
			assert.equal(storage.session[0].expiresAt.getTime(), dueExpiry);
			const refreshed = await auth.handler(new Request(origin + "/auth/get-session", { method: "POST", headers }));
			assert.equal(refreshed.status, 200);
			assert.ok((await refreshed.json()).user);
			assert.ok(storage.session[0].expiresAt.getTime() > dueExpiry);
			assert.match(refreshed.headers.get("set-cookie"), new RegExp("Max-Age=" + sessionPolicy.expiresIn, "i"));
			// Read-only background checks cannot keep an idle session alive forever.
			storage.session[0].expiresAt = new Date(Date.now() - 1000);
			const expired = await auth.handler(new Request(origin + "/auth/get-session", { headers }));
			assert.equal(await expired.json(), null);
			const cannotRevive = await auth.handler(new Request(origin + "/auth/get-session", { method: "POST", headers }));
			assert.equal(await cannotRevive.json(), null);
			assert.equal(storage.session.length, 0);
		`
		expect(() =>
			execFileSync(process.execPath, ["--input-type=module", "-e", script], {
				cwd: resolve(__dirname, "../../.."),
				timeout: 30_000,
				stdio: "pipe",
			})
		).not.toThrow()
	})
	it("clears only this application's stale non-remembered preference after a successful remembered sign-in", async () => {
		const actor = loginActor()
		const { captured, expiredCookies } = options({}, actor)
		const cookie = {
			name: "quanby-accounting.dont_remember",
			attributes: { path: "/", httpOnly: true },
		}
		const ctx = {
			...loginContext({ user: { id: actor.id } }),
			context: {
				returned: { user: { id: actor.id } },
				newSession: { session: { id: "new-session" } },
				authCookies: { dontRememberToken: cookie },
			},
		}
		await captured.hooks.after(ctx)
		expect(expiredCookies).toEqual([cookie])
	})
	it.each(["pending-two-factor", "not-remembered"])(
		"does not clear session preference for %s",
		async mode => {
			const actor = loginActor()
			const { captured, expiredCookies } = options({}, actor)
			const ctx = {
				...loginContext({ user: { id: actor.id } }),
				body: { email: actor.email, ...(mode === "not-remembered" ? { rememberMe: false } : {}) },
				context: {
					returned: { user: { id: actor.id } },
					newSession: mode === "pending-two-factor" ? null : { session: { id: "new-session" } },
					authCookies: { dontRememberToken: { name: "quanby-accounting.dont_remember" } },
				},
			}
			await captured.hooks.after(ctx)
			expect(expiredCookies).toEqual([])
		}
	)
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
		expect(smtp).toBeUndefined()
		const otp = captured.plugins.find((plugin: any) => plugin.name === "two-factor").options
			.otpOptions
		await expect(
			otp.sendOTP({ user: { email: "a@example.test" }, otp: "123456" }, {})
		).rejects.toThrow("Mail delivery is unavailable")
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
			expect.objectContaining({
				userId: actor.id,
				action: "login",
				module: "authentication",
				newValues: { actorRole: "super_administrator" },
			}),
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
