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
	const limit = jest.fn().mockResolvedValue(actor ? [actor] : [])
	const db = { select: () => ({ from: () => ({ where: () => ({ limit }) }) }) }
	const apiError = class extends Error {
		constructor(_status: string, body: { message: string }) {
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
	return { captured, smtp }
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
})
