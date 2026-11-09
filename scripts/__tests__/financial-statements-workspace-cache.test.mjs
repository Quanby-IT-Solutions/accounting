import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")

function fixture() {
	let identity = { userId: "user-a", companyId: "company-a" }
	let session = { user: { id: "user-a" } }
	let loading = false
	const queries = Object.fromEntries(
		["list", "get", "preview"].map(name => [
			name,
			{
				queryOptions: options => ({
					...options,
					queryKey: ["orpc", "financialStatements", name, options.input],
				}),
			},
		])
	)
	const modules = {
		"@tanstack/react-query": { useQuery: options => options },
		"@/services/orpc/client": { orpc: { financialStatements: queries } },
		"@/services/better-auth/context/auth-provider": {
			useAuth: () => ({ session, isLoading: loading }),
		},
		"@/services/realtime/workspace-context": { useRealtimeWorkspace: () => identity },
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/financial-statements/api/use-financial-statements.ts"),
				"utf8"
			),
			{
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}
		).outputText,
		{
			module,
			exports: module.exports,
			require: name => {
				assert.ok(Object.hasOwn(modules, name), name)
				return modules[name]
			},
		}
	)
	return {
		hooks: module.exports,
		set(nextIdentity, nextSession = { user: { id: nextIdentity?.userId } }, pending = false) {
			identity = nextIdentity
			session = nextSession
			loading = pending
		},
	}
}

test("financial statement list, detail and preview caches cannot cross client or user boundaries", () => {
	const f = fixture()
	for (const query of [
		() => f.hooks.useFinancialStatementRunsQuery(),
		() => f.hooks.useFinancialStatementRunQuery(42),
		() =>
			f.hooks.usePreviewFinancialStatementQuery({ statementType: "income_statement", periodId: 1 }),
	]) {
		f.set({ userId: "user-a", companyId: "company-a" })
		const first = query()
		assert.equal(first.enabled, true)
		f.set({ userId: "user-a", companyId: "client-b" })
		assert.notEqual(JSON.stringify(first.queryKey), JSON.stringify(query().queryKey))
		f.set({ userId: "user-b", companyId: "company-a" })
		assert.notEqual(JSON.stringify(first.queryKey), JSON.stringify(query().queryKey))
	}
})

test("statement queries wait for a matching authenticated workspace and valid selection", () => {
	const f = fixture()
	for (const [identity, session, loading] of [
		[null, null, false],
		[{ userId: "user-a", companyId: null }, { user: { id: "user-a" } }, false],
		[{ userId: "user-a", companyId: "a" }, { user: { id: "user-b" } }, false],
		[{ userId: "user-a", companyId: "a" }, { user: { id: "user-a" } }, true],
	]) {
		f.set(identity, session, loading)
		assert.equal(f.hooks.useFinancialStatementRunsQuery().enabled, false)
		assert.equal(f.hooks.useFinancialStatementRunQuery(42).enabled, false)
		assert.equal(
			f.hooks.usePreviewFinancialStatementQuery({ statementType: "income_statement", periodId: 1 })
				.enabled,
			false
		)
	}
	f.set({ userId: "user-a", companyId: "company-a" })
	assert.equal(f.hooks.useFinancialStatementRunsQuery({}, false).enabled, false)
	assert.equal(f.hooks.useFinancialStatementRunQuery(null).enabled, false)
	assert.equal(f.hooks.usePreviewFinancialStatementQuery(null).enabled, false)
})
