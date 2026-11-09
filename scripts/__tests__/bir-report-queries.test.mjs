import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

test("report-list cache keys isolate accounts while preserving report mutation invalidation", async () => {
	let identity = { session: { user: { id: "actor-a" } }, isLoading: false }
	const invalidated = []
	const module = { exports: {} }
	const source = ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/bir-compliance/api/use-bir-compliance.ts"),
			"utf8"
		),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "@tanstack/react-query")
				return {
					useQuery: options => options,
					useMutation: options => options,
					useQueryClient: () => ({ invalidateQueries: options => invalidated.push(options) }),
				}
			if (name === "@/services/better-auth/context/auth-provider")
				return { useAuth: () => identity }
			if (name === "@/services/orpc/client")
				return {
					orpc: {
						birReports: {
							list: {
								queryOptions: options => ({
									...options,
									queryKey: ["birReports", "list", { input: options.input }],
								}),
							},
							generate: { mutationOptions: options => options },
							key: () => ["birReports"],
						},
					},
				}
			throw new Error(`Unexpected report-query import: ${name}`)
		},
	})
	const { useBirReportsQuery, useGenerateBirReportMutation } = module.exports
	const first = useBirReportsQuery({ reportType: "2551Q" })
	identity = { session: { user: { id: "actor-b" } }, isLoading: false }
	const second = useBirReportsQuery({ reportType: "2551Q" })
	assert.equal(first.enabled, true)
	assert.equal(second.enabled, true)
	assert.equal(first.queryKey.at(-1).actorId, "actor-a")
	assert.equal(second.queryKey.at(-1).actorId, "actor-b")
	assert.notEqual(JSON.stringify(first.queryKey), JSON.stringify(second.queryKey))
	assert.deepEqual(JSON.parse(JSON.stringify(first.queryKey.slice(0, -1))), [
		"birReports",
		"list",
		{ input: { reportType: "2551Q" } },
	])
	assert.equal(useBirReportsQuery({}, false).enabled, false)
	identity = { session: { user: { id: "actor-b" } }, isLoading: true }
	assert.equal(useBirReportsQuery().enabled, false)
	identity = { session: null, isLoading: false }
	const signedOut = useBirReportsQuery()
	assert.equal(signedOut.enabled, false)
	assert.equal(signedOut.queryKey.at(-1).actorId, null)
	await useGenerateBirReportMutation().onSuccess()
	assert.deepEqual(JSON.parse(JSON.stringify(invalidated)), [{ queryKey: ["birReports"] }])
})
