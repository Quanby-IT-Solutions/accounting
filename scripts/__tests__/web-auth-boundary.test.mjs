import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { createContext, runInContext } from "node:vm"
import ts from "typescript"

const { QueryClient } = createRequire(new URL("../../apps/web/package.json", import.meta.url))(
	"@tanstack/react-query"
)

const source = readFileSync(
	new URL("../../apps/web/services/better-auth/auth-server.ts", import.meta.url),
	"utf8"
)

// Match Next's verbatimModuleSyntax setting: inline `type` specifiers can leave
// empty runtime imports, which initialize the backend auth package's env checks.
const emitted = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.ESNext,
		target: ts.ScriptTarget.ES2022,
		verbatimModuleSyntax: true,
	},
}).outputText

function loadSessionProxy(response, { cookieHeader = "test-session-cookie" } = {}) {
	const fetchCalls = []
	const timeouts = []
	const warnings = []
	const exports = {}
	const context = createContext({
		exports,
		process: { env: {} },
		console: { warn: (...args) => warnings.push(args) },
		require(name) {
			if (name === "react") return { cache: callback => callback }
			if (name === "@/core/lib/cookie-utils") return { getCookieHeader: async () => cookieHeader }
			if (name === "./lib/utils") return { getAuthUrl: () => "http://backend.invalid/api/v1/auth" }
			throw new Error(`Unexpected frontend runtime dependency: ${name}`)
		},
		fetch: async (...args) => {
			fetchCalls.push(args)
			const result = typeof response === "function" ? await response(fetchCalls.length) : response
			return { ...result, headers: result?.headers ?? new Headers() }
		},
		AbortSignal: {
			timeout(ms) {
				timeouts.push(ms)
				return { timeoutMs: ms }
			},
		},
	})
	const commonJs = ts.transpileModule(emitted, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	runInContext(commonJs, context)
	return { getSession: exports.getSession, fetchCalls, timeouts, warnings }
}

test("frontend session proxy loads without backend auth secrets or database initialization", async () => {
	const { getSession, fetchCalls, timeouts } = loadSessionProxy({ ok: false, status: 401 })
	assert.equal(await getSession(), null)
	assert.equal(fetchCalls.length, 1)
	assert.equal(
		fetchCalls[0][0],
		"http://backend.invalid/api/v1/auth/get-session?disableRefresh=true&disableCookieCache=true"
	)
	assert.equal(fetchCalls[0][1].headers.cookie, "test-session-cookie")
	assert.equal(fetchCalls[0][1].cache, "no-store")
	assert.equal(fetchCalls[0][1].redirect, "manual")
	assert.deepEqual(timeouts, [15_000])
	assert.equal(fetchCalls[0][1].signal.timeoutMs, 15_000)
})

test("frontend session proxy still returns the backend session", async () => {
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	const { getSession } = loadSessionProxy({ ok: true, json: async () => session })
	assert.equal(await getSession(), session)
})

test("no browser cookies is unauthenticated without a backend lookup", async () => {
	const { getSession, fetchCalls } = loadSessionProxy(null, { cookieHeader: "" })
	assert.equal(await getSession(), null)
	assert.equal(fetchCalls.length, 0)
})

test("only confirmed unauthorized responses or a successful null session are unauthenticated", async () => {
	for (const response of [
		{ ok: false, status: 401 },
		{ ok: false, status: 403 },
		{ ok: true, status: 200, json: async () => null },
	]) {
		const { getSession, fetchCalls } = loadSessionProxy(response)
		assert.equal(await getSession(), null)
		assert.equal(fetchCalls.length, 1)
	}
})

test("transient backend failures retry once and recover the authoritative session", async () => {
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	for (const status of [408, 500, 502, 503, 504]) {
		const { getSession, fetchCalls } = loadSessionProxy(attempt =>
			attempt === 1 ? { ok: false, status } : { ok: true, status: 200, json: async () => session }
		)
		assert.equal(await getSession(), session)
		assert.equal(fetchCalls.length, 2, `HTTP ${status}`)
	}
})

test("network, timeout and malformed JSON failures get one bounded retry", async () => {
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	for (const error of [new Error("ECONNREFUSED private backend"), new Error("TimeoutError")]) {
		const { getSession, fetchCalls, timeouts } = loadSessionProxy(attempt => {
			if (attempt === 1) throw error
			return { ok: true, status: 200, json: async () => session }
		})
		assert.equal(await getSession(), session)
		assert.equal(fetchCalls.length, 2)
		assert.deepEqual(timeouts, [15_000, 15_000])
	}
	const { getSession, fetchCalls } = loadSessionProxy(attempt => ({
		ok: true,
		status: 200,
		json: async () => {
			if (attempt === 1) throw new SyntaxError("private response body")
			return session
		},
	}))
	assert.equal(await getSession(), session)
	assert.equal(fetchCalls.length, 2)
})

test("exhausted service or malformed payload failures never become a logout", async () => {
	for (const response of [
		{ ok: false, status: 503 },
		{ ok: true, status: 200, json: async () => ({ message: "private upstream failure" }) },
		{ ok: true, status: 200, json: async () => ({ user: { id: "company-user" } }) },
		{ ok: true, status: 200, json: async () => ({ user: { id: "" }, session: { id: "s" } }) },
		() => {
			throw new Error("secret-credential at http://private-backend")
		},
	]) {
		const { getSession, fetchCalls } = loadSessionProxy(response)
		await assert.rejects(getSession(), error => {
			assert.equal(error.message, "Your session could not be verified. Please try again.")
			assert.doesNotMatch(error.message, /secret|private|http:/)
			return true
		})
		assert.equal(fetchCalls.length, 2)
	}
})

test("permanent or redirect failures fail closed without a pointless retry", async () => {
	for (const status of [302, 400, 404]) {
		const { getSession, fetchCalls } = loadSessionProxy({ ok: false, status })
		await assert.rejects(getSession(), /Your session could not be verified/)
		assert.equal(fetchCalls.length, 1)
	}
})

test("a throttled verification preserves the retry deadline without immediately retrying", async () => {
	for (const header of ["retry-after", "x-retry-after"]) {
		const { getSession, fetchCalls, warnings } = loadSessionProxy({
			ok: false,
			status: 429,
			headers: new Headers({ [header]: "12" }),
		})
		await assert.rejects(getSession(), error => {
			assert.equal(error.name, "SessionVerificationError")
			assert.equal(error.status, 429)
			assert.equal(error.retryAfterMs, 12_000)
			return true
		})
		assert.equal(fetchCalls.length, 1)
		assert.equal(warnings.length, 1)
		assert.deepEqual(JSON.parse(JSON.stringify(warnings[0][1])), {
			reason: "http",
			status: 429,
			attempts: 1,
		})
	}
})

test("verification diagnostics retain status without exposing private errors or cookies", async () => {
	const { getSession, warnings } = loadSessionProxy({ ok: false, status: 503 })
	await assert.rejects(getSession(), error => {
		assert.equal(error.status, 503)
		return true
	})
	assert.deepEqual(JSON.parse(JSON.stringify(warnings[0][1])), {
		reason: "http",
		status: 503,
		attempts: 2,
	})
	const network = loadSessionProxy(() => {
		throw new Error("secret-credential at http://private-backend")
	})
	await assert.rejects(network.getSession())
	assert.doesNotMatch(
		JSON.stringify(network.warnings),
		/secret|private-backend|test-session-cookie/
	)
})

function loadClientSessionQuery(result) {
	const exports = {}
	const context = createContext({
		exports,
		require(name) {
			if (name === "next/navigation") return { useRouter() {} }
			if (name === "@tanstack/react-query") return { queryOptions: options => options }
			if (name === "sonner") return { toast: {} }
			if (name === "@/services/better-auth/auth-client") {
				return {
					authClient: {
						getSession: async () => (typeof result === "function" ? result() : result),
					},
				}
			}
			if (name === "@/features/offline/components/offline-provider") return {}
			throw new Error(`Unexpected session query dependency: ${name}`)
		},
	})
	const clientSource = readFileSync(
		new URL("../../apps/web/features/auth/api/session.hooks.ts", import.meta.url),
		"utf8"
	)
	runInContext(
		ts.transpileModule(clientSource, {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		context
	)
	return exports.sessionOptions
}

test("client session query keeps confirmed missing sessions distinct from service errors", async () => {
	for (const result of [
		{ data: null, error: null },
		{ error: { status: 401 } },
		{ error: { status: 403 } },
	]) {
		assert.equal(await loadClientSessionQuery(result).queryFn(), null)
	}
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	assert.equal(await loadClientSessionQuery({ data: session, error: null }).queryFn(), session)
	for (const result of [{ error: { status: 503 } }, { data: undefined, error: null }]) {
		const query = loadClientSessionQuery(result)
		await assert.rejects(query.queryFn(), error => {
			assert.match(error.message, /session could not be verified/)
			assert.equal(query.retry(0, error), true)
			assert.equal(query.retry(1, error), false)
			return true
		})
	}
})

test("client session query does not retry a permanent service error", async () => {
	const query = loadClientSessionQuery({ error: { status: 404 } })
	await assert.rejects(query.queryFn(), error => {
		assert.equal(query.retry(0, error), false)
		return true
	})
})

test("transient getSession failures preserve the last verified client session in the real query cache", async () => {
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	let response = { data: session, error: null }
	const query = loadClientSessionQuery(() => response)
	const client = new QueryClient()
	try {
		assert.equal(await client.fetchQuery({ ...query, staleTime: 0, retry: false }), session)
		for (const error of [{ status: 503 }, { status: 502 }, { message: "Network unavailable" }]) {
			response = { error }
			await assert.rejects(client.fetchQuery({ ...query, staleTime: 0, retry: false }))
			assert.equal(client.getQueryData(query.queryKey), session)
		}
		response = { data: null, error: null }
		assert.equal(await client.fetchQuery({ ...query, staleTime: 0, retry: false }), null)
		assert.equal(client.getQueryData(query.queryKey), null)
	} finally {
		client.clear()
	}
})
