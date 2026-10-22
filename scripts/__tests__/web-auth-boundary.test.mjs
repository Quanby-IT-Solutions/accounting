import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { createContext, runInContext } from "node:vm"
import ts from "typescript"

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

function loadSessionProxy(response) {
	const fetchCalls = []
	const exports = {}
	const context = createContext({
		exports,
		process: { env: {} },
		require(name) {
			if (name === "react") return { cache: callback => callback }
			if (name === "@/core/lib/cookie-utils")
				return { getCookieHeader: async () => "test-session-cookie" }
			if (name === "./lib/utils") return { getAuthUrl: () => "http://backend.invalid/api/v1/auth" }
			throw new Error(`Unexpected frontend runtime dependency: ${name}`)
		},
		fetch: async (...args) => {
			fetchCalls.push(args)
			return response
		},
	})
	const commonJs = ts.transpileModule(emitted, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	runInContext(commonJs, context)
	return { getSession: exports.getSession, fetchCalls }
}

test("frontend session proxy loads without backend auth secrets or database initialization", async () => {
	const { getSession, fetchCalls } = loadSessionProxy({ ok: false })
	assert.equal(await getSession(), null)
	assert.equal(fetchCalls.length, 1)
	assert.equal(fetchCalls[0][0], "http://backend.invalid/api/v1/auth/get-session")
	assert.equal(fetchCalls[0][1].headers.cookie, "test-session-cookie")
	assert.equal(fetchCalls[0][1].cache, "no-store")
})

test("frontend session proxy still returns the backend session", async () => {
	const session = { user: { id: "company-user" }, session: { id: "test-session" } }
	const { getSession } = loadSessionProxy({ ok: true, json: async () => session })
	assert.equal(await getSession(), session)
})
