import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"
import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import * as api from "better-auth/api"
import * as cookies from "better-auth/cookies"

const root = resolve(import.meta.dirname, "../../..")
const require = createRequire(resolve(root, "package.json"))
const ts = require("typescript")
function load(path, modules = {}) {
	const filename = resolve(root, path),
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
			process: { env: {}, cwd: () => root },
			URL,
			Date,
			console,
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import ${name}`)
			},
		},
		{ filename }
	)
	return module.exports
}
function actualOptions() {
	let captured
	const actor = {
		id: "synthetic-user",
		email: "session@example.test",
		name: "Synthetic User",
		role: "accountant",
		isAdmin: false,
		isSuspended: false,
		lockedAt: null,
		failedLoginCount: 0,
	}
	const db = {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [actor] }) }) }),
		update: () => ({ set: () => ({ where: async () => {} }) }),
		insert: () => ({ values: async () => {} }),
	}
	const deployment = load("packages/auth/src/deployment.ts")
	const config = load("packages/auth/src/config.ts", {
		"node:fs": { existsSync: () => false },
		"node:path": { resolve },
		"@t3-oss/env-core": { createEnv: () => ({}) },
		"better-auth": { betterAuth: options => (captured = options) },
		"better-auth/adapters/drizzle": { drizzleAdapter: () => ({}) },
		"better-auth/api": api,
		"better-auth/cookies": cookies,
		"better-auth/plugins": { twoFactor: () => ({}), openAPI: () => ({}) },
		"drizzle-orm": { eq: () => ({}) },
		"nodemailer": { createTransport: () => ({}) },
		"zod": { z: { string: () => ({ optional() {} }) } },
		"@repo/contracts/password-policy": { MIN_PASSWORD_LENGTH: 12, MAX_PASSWORD_LENGTH: 128 },
		"@repo/contracts/product-identity": load("packages/contracts/src/product-identity.ts"),
		"@repo/db/client": { createDBClient: () => db },
		"@repo/db/schema": { users: {} },
		"./deployment.js": deployment,
		"./workspace-session.js": { workspaceSessionPlugin: () => ({}) },
	})
	config.createAuth()
	return captured
}
function cookieJar() {
	const values = new Map()
	return {
		apply(headers) {
			for (const raw of headers.getSetCookie()) {
				const first = raw.split(";")[0],
					index = first.indexOf("="),
					name = first.slice(0, index)
				if (/(?:^|;)\s*Max-Age=0(?:;|$)/i.test(raw)) values.delete(name)
				else values.set(name, first.slice(index + 1))
			}
		},
		header() {
			return [...values].map(([k, v]) => `${k}=${v}`).join("; ")
		},
		has(name) {
			return values.has(name)
		},
	}
}
async function fixture() {
	const options = actualOptions(),
		storage = { user: [], session: [], account: [], verification: [] },
		origin = "http://localhost:39012",
		jar = cookieJar()
	const auth = betterAuth({
		baseURL: origin,
		basePath: "/auth",
		secret: "synthetic-session-renewal-regression-secret-123456",
		database: memoryAdapter(storage),
		emailAndPassword: { enabled: true },
		session: options.session,
		advanced: options.advanced,
		hooks: options.hooks,
		rateLimit: { enabled: false },
	})
	async function request(path, body, method = body ? "POST" : "GET") {
		const response = await auth.handler(
			new Request(origin + "/auth" + path, {
				method,
				headers: {
					origin,
					cookie: jar.header(),
					...(body ? { "content-type": "application/json" } : {}),
				},
				...(body ? { body: JSON.stringify(body) } : {}),
			})
		)
		jar.apply(response.headers)
		return response
	}
	const credentials = { email: "session@example.test", password: "SyntheticSessionPassword123!" }
	const created = await request("/sign-up/email", {
		...credentials,
		name: "Synthetic User",
		rememberMe: false,
	})
	assert.equal(created.status, 200)
	return { options, storage, jar, request, credentials }
}
test("actual remembered sign-in clears an earlier own-app dont_remember cookie and POST renews both storage and cookie", async () => {
	const { options, storage, jar, request, credentials } = await fixture()
	const preference = `${options.advanced.cookiePrefix}.dont_remember`
	assert.equal(jar.has(preference), true)
	const nonRemembered = storage.session[0],
		originalExpiry = nonRemembered.expiresAt.getTime()
	const noRenew = await request("/get-session", undefined, "POST")
	assert.equal(noRenew.status, 200)
	assert.equal(
		nonRemembered.expiresAt.getTime(),
		originalExpiry,
		"installed Better Auth intentionally skips renewal with dont_remember"
	)
	const signedIn = await request("/sign-in/email", { ...credentials, rememberMe: true })
	assert.equal(signedIn.status, 200)
	assert.equal(
		jar.has(preference),
		false,
		"the actual configured successful-login hook clears its own stale preference"
	)
	const session = storage.session.at(-1),
		dueExpiry = Date.now() + (options.session.expiresIn - options.session.updateAge - 1) * 1000
	session.expiresAt = new Date(dueExpiry)
	const inspect = await request("/get-session")
	assert.equal((await inspect.json()).needsRefresh, true)
	assert.equal(
		session.expiresAt.getTime(),
		dueExpiry,
		"GET and background reads do not extend inactivity"
	)
	const renewed = await request("/get-session", undefined, "POST")
	assert.equal(renewed.status, 200)
	assert.ok(session.expiresAt.getTime() > dueExpiry)
	assert.match(renewed.headers.get("set-cookie"), /Max-Age=2592000/i)
	assert.equal(options.session.expiresIn, 30 * 24 * 60 * 60)
	session.expiresAt = new Date(Date.now() - 1000)
	const expired = await request("/get-session", undefined, "POST")
	assert.equal(await expired.json(), null, "POST cannot revive an expired session")
})
test("remembered policy still honors explicit sign-out and server-side revocation", async () => {
	const { storage, request, credentials } = await fixture()
	assert.equal((await request("/sign-in/email", { ...credentials, rememberMe: true })).status, 200)
	assert.equal((await request("/sign-out", {}, "POST")).status, 200)
	assert.equal(await (await request("/get-session", undefined, "POST")).json(), null)
	assert.equal((await request("/sign-in/email", { ...credentials, rememberMe: true })).status, 200)
	storage.session.splice(0)
	assert.equal(
		await (await request("/get-session", undefined, "POST")).json(),
		null,
		"a revoked DB session remains unavailable even with its remembered cookie"
	)
})
