import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"
import { APIError } from "better-auth/api"

const root = resolve(import.meta.dirname, "../../..")
const require = createRequire(resolve(root, "apps/backend/package.json"))
const ts = require("typescript")
const nest = require("@nestjs/common")
function fixture(error, actorFailure = false) {
	let middleware,
		handlerCalled = false
	const modules = {
		"@nestjs/common": {
			...nest,
			Logger: class {
				log() {}
			},
		},
		"better-auth/api": { APIError },
		"better-auth/node": {
			fromNodeHeaders: headers => headers,
			toNodeHandler: () => async () => {
				handlerCalled = true
			},
		},
		"@repo/auth": {
			AUTH_BASE_PATH: "/auth",
			getAuth: () => ({
				api: {
					getSession: async () => {
						if (!actorFailure) throw error
						return { user: { id: "synthetic-user" } }
					},
				},
			}),
		},
		"@/common/security/actor-policy": {
			requireCurrentActor: async () => {
				throw error
			},
		},
		"@/config/api-versions.config": { getVersionKeys: () => ["v1"] },
		"@/utils/openapi": { generateBetterAuthSchema: () => ({}) },
	}
	const filename = resolve(root, "apps/backend/src/config/auth.config.ts"),
		module = { exports: {} }
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			require: name => {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import ${name}`)
			},
		},
		{ filename }
	)
	module.exports.setupBetterAuth({
		getHttpAdapter: () => ({
			getInstance: () => ({
				use: value => {
					middleware = value
				},
				get() {},
			}),
		}),
	})
	const headers = new Map(),
		response = {
			statusCode: 200,
			setHeader: (name, value) => headers.set(name.toLowerCase(), value),
			end: body => {
				response.body = JSON.parse(body)
			},
		}
	return {
		run: () =>
			middleware({ url: "/api/v1/auth/get-session", headers: {} }, response, () => {
				throw new Error("Auth path must remain handled")
			}),
		response,
		headers,
		handled: () => handlerCalled,
	}
}
for (const [description, error, status, actorFailure] of [
	[
		"real Better Auth denied live session",
		new APIError("UNAUTHORIZED", { code: "SESSION_UNAVAILABLE", message: "Account unavailable" }),
		401,
		false,
	],
	[
		"real Better Auth forbidden account",
		new APIError("FORBIDDEN", { message: "Account forbidden" }),
		403,
		false,
	],
	["Nest suspended account", new nest.UnauthorizedException("Suspended"), 401, true],
	[
		"Nest required password change",
		new nest.ForbiddenException("Change your password before continuing"),
		403,
		true,
	],
	[
		"transient Better Auth failure",
		new APIError("INTERNAL_SERVER_ERROR", { message: "Temporary lookup failure" }),
		503,
		false,
	],
	["network or database failure", new Error("Temporary database connection failure"), 503, false],
	[
		"untrusted status-shaped object",
		{ statusCode: 401, status: 401, message: "untrusted" },
		503,
		false,
	],
])
	test(`auth middleware normalizes ${description} without clearing a cookie`, async () => {
		const f = fixture(error, actorFailure)
		await f.run()
		assert.equal(f.response.statusCode, status)
		assert.equal(f.headers.get("cache-control"), "no-store")
		assert.equal(f.headers.has("set-cookie"), false)
		assert.equal(f.handled(), false)
		assert.equal(
			f.response.body.message,
			status === 503
				? "Session verification is temporarily unavailable. Please try again."
				: status === 403 && error instanceof nest.HttpException
					? error.message
					: "Account or session is unavailable"
		)
	})
