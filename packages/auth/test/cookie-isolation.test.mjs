import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import { createCookieGetter, getCookies } from "better-auth/cookies"
import { twoFactor } from "better-auth/plugins"

const root = resolve(import.meta.dirname, "../../..")
const require = createRequire(resolve(root, "package.json"))
const ts = require("typescript")
const source = ts.transpileModule(
	readFileSync(resolve(root, "packages/auth/src/deployment.ts"), "utf8"),
	{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText
const loaded = { exports: {} }
new Function("module", "exports", source)(loaded, loaded.exports)
const { ACCOUNTING_AUTH_COOKIE_PREFIX, getAuthCookieSettings } = loaded.exports

test("all deployment modes isolate core and plugin cookies while preserving transport security", () => {
	for (const [environment, baseURL, secure] of [
		[{}, "http://localhost:39071", false],
		[{}, "https://accounting.example.test", true],
		[
			{ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL: "http://accounting.lan:39071" },
			"http://accounting.lan:39071",
			false,
		],
		[
			{ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL: "https://accounting.lan" },
			"https://accounting.lan",
			true,
		],
	]) {
		const options = { baseURL, advanced: getAuthCookieSettings(environment) }
		const prefix = `${secure ? "__Secure-" : ""}${ACCOUNTING_AUTH_COOKIE_PREFIX}.`
		for (const cookie of Object.values(getCookies(options))) {
			assert.ok(cookie.name.startsWith(prefix), cookie.name)
			assert.equal(cookie.attributes.secure, secure)
			assert.equal(cookie.attributes.path, "/")
			assert.equal(cookie.attributes.httpOnly, true)
			assert.equal(cookie.attributes.sameSite, "lax")
			assert.equal(cookie.attributes.domain, undefined)
		}
		// Better Auth's OAuth and two-factor plugins use this same cookie factory.
		const createCookie = createCookieGetter(options)
		for (const purpose of ["state", "two_factor", "trust_device", "oauth_state"]) {
			assert.equal(createCookie(purpose).name, `${prefix}${purpose}`)
		}
	}
})

function cookieJar() {
	// Cookies belong to the host and path, rather than a server port. Both apps
	// below deliberately share a host and this jar, as they do in the browser.
	const values = new Map()
	return {
		header: () => [...values].map(([name, value]) => `${name}=${value}`).join("; "),
		apply(response) {
			for (const value of response.headers.getSetCookie()) {
				const pair = value.split(";", 1)[0]
				const index = pair.indexOf("=")
				const name = pair.slice(0, index)
				if (/;\s*Max-Age=0(?:;|$)/i.test(value) || pair.slice(index + 1) === "") values.delete(name)
				else values.set(name, pair.slice(index + 1))
			}
		},
	}
}

function instance(origin, accounting) {
	const storage = { user: [], session: [], account: [], verification: [], twoFactor: [] }
	const auth = betterAuth({
		baseURL: origin,
		basePath: "/auth",
		// Same secret makes the test stronger: isolation must come from the
		// namespace and live store, rather than an incidental signature mismatch.
		secret: "synthetic-shared-cookie-test-secret-12345678901234567890",
		database: memoryAdapter(storage),
		emailAndPassword: { enabled: true },
		rateLimit: { enabled: false },
		session: {
			cookieCache: { enabled: false },
			deferSessionRefresh: true,
			expiresIn: 1800,
			updateAge: 300,
		},
		advanced: accounting
			? getAuthCookieSettings({ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL: origin })
			: { useSecureCookies: origin.startsWith("https:") },
		plugins: [twoFactor()],
	})
	return {
		auth,
		storage,
		request(path, { method = "GET", cookie = "", body } = {}) {
			return auth.handler(
				new Request(`${origin}/auth/${path}`, {
					method,
					headers: {
						origin,
						cookie,
						...(body ? { "content-type": "application/json" } : {}),
					},
					...(body ? { body: JSON.stringify(body) } : {}),
				})
			)
		},
	}
}

for (const protocol of ["http", "https"]) {
	test(`real ${protocol} login, renewal and logout never consume or overwrite another app's cookies`, async () => {
		const accounting = instance(`${protocol}://localhost:39071`, true)
		const other = instance(`${protocol}://localhost:39072`, false)
		const jar = cookieJar()
		for (const [app, name, email] of [
			[accounting, "Accounting Operator", "accounting@example.test"],
			[other, "Other App Operator", "other@example.test"],
		]) {
			const signup = await app.request("sign-up/email", {
				method: "POST",
				cookie: jar.header(),
				body: { name, email, password: "SyntheticPassword123!" },
			})
			assert.equal(signup.status, 200)
			jar.apply(signup)
		}
		const read = async app => {
			const response = await app.request("get-session", { cookie: jar.header() })
			assert.equal(response.status, 200)
			return response.json()
		}
		assert.equal((await read(accounting)).user.email, "accounting@example.test")
		assert.equal((await read(other)).user.email, "other@example.test")
		const context = await accounting.auth.$context
		for (const purpose of ["two_factor", "trust_device", "state"])
			assert.match(context.createAuthCookie(purpose).name, /quanby-accounting\./)

		const before = Date.now() + 1499 * 1000
		accounting.storage.session[0].expiresAt = new Date(before)
		const renewed = await accounting.request("get-session", {
			method: "POST",
			cookie: jar.header(),
		})
		assert.equal(renewed.status, 200)
		assert.equal((await renewed.json()).user.email, "accounting@example.test")
		assert.ok(accounting.storage.session[0].expiresAt.getTime() > before)
		assert.ok(renewed.headers.getSetCookie().some(value => /Max-Age=1800/i.test(value)))
		assert.ok(
			renewed.headers
				.getSetCookie()
				.every(value => /^(?:__Secure-)?quanby-accounting\./.test(value))
		)
		jar.apply(renewed)
		const signedOut = await accounting.request("sign-out", {
			method: "POST",
			cookie: jar.header(),
		})
		assert.equal(signedOut.status, 200)
		assert.ok(signedOut.headers.getSetCookie().length > 0)
		assert.ok(
			signedOut.headers
				.getSetCookie()
				.every(value => /^(?:__Secure-)?quanby-accounting\./.test(value))
		)
		jar.apply(signedOut)
		assert.equal(await read(accounting), null)
		assert.equal((await read(other)).user.email, "other@example.test")
	})
}

test("a legacy default cookie is not silently adopted, even if it names a live accounting session", async () => {
	const app = instance("http://localhost:39071", true)
	const signup = await app.request("sign-up/email", {
		method: "POST",
		body: {
			name: "Accounting Operator",
			email: "legacy@example.test",
			password: "SyntheticPassword123!",
		},
	})
	assert.equal(signup.status, 200)
	const tokenCookie = signup.headers
		.getSetCookie()
		.find(value => value.startsWith(`${ACCOUNTING_AUTH_COOKIE_PREFIX}.session_token=`))
	assert.ok(tokenCookie)
	const legacyCookie = tokenCookie
		.split(";", 1)[0]
		.replace(ACCOUNTING_AUTH_COOKIE_PREFIX, "better-auth")
	const response = await app.request("get-session", { cookie: legacyCookie })
	assert.equal(response.status, 200)
	assert.equal(await response.json(), null)
	assert.ok(app.storage.session.length > 0, "The test must retain the live accounting session.")
})
