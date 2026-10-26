import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			Error,
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected shared request import: ${name}`)
				return imports[name]
			},
			...globals,
		}
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")

function fixture(path, body, status = 401, json = true) {
	const requests = []
	const cacheChanges = []
	const api = load(
		path,
		{
			"@/core/lib/api-error": errors,
			"@tanstack/react-query": {
				useQuery: options => options,
				useQueryClient: () => ({
					setQueryData: (...args) => cacheChanges.push(args),
					invalidateQueries: (...args) => cacheChanges.push(args),
				}),
				useMutation: options => ({
					async mutateAsync(input) {
						const result = await options.mutationFn(input)
						await options.onSuccess?.(result, input)
						return result
					},
				}),
			},
		},
		{
			fetch: async (url, init) => {
				requests.push({ url, ...init })
				return new Response(json ? JSON.stringify(body) : body, { status })
			},
		}
	)
	return { api, requests, cacheChanges }
}

const helpers = [
	{
		name: "persisted accounting records",
		path: "apps/web/features/accounting-fmis/api/use-persisted-accounting-records.ts",
		fallback: "Unable to save accounting records.",
		edit: api =>
			api.usePersistedAccountingRecords("payroll", "user-a").save.mutateAsync({
				id: "record-a",
				status: "Draft",
				name: "Unsaved change",
			}),
	},
	{
		name: "stock card records",
		path: "apps/web/features/gam/stock-cards/api/use-stock-cards.ts",
		fallback: "Request failed (502)",
		edit: api =>
			api.useUpdateStockCardMutation().mutateAsync({
				id: 7,
				values: { itemName: "Unsaved change" },
				status: "Draft",
			}),
	},
]

for (const helper of helpers) {
	test(`${helper.name} exposes nested account rejection without accepting the edit`, async () => {
		const { api, requests, cacheChanges } = fixture(helper.path, {
			success: false,
			error: { code: "UnauthorizedException", message: "This account is unavailable" },
		})
		await assert.rejects(helper.edit(api), { message: "This account is unavailable" })
		assert.equal(requests.length, 1)
		assert.match(requests[0].body, /Unsaved change/)
		assert.deepEqual(cacheChanges, [], "a rejected edit never replaces or invalidates saved rows")
	})

	test(`${helper.name} exposes all nested validation messages`, async () => {
		const { api } = fixture(
			helper.path,
			{ error: { message: ["Name is required.", "Choose a valid status."] } },
			400
		)
		await assert.rejects(helper.edit(api), {
			message: "Name is required.\nChoose a valid status.",
		})
	})

	test(`${helper.name} uses a safe fallback for non-JSON proxy failures`, async () => {
		const { api } = fixture(helper.path, "<html>private proxy response</html>", 502, false)
		await assert.rejects(helper.edit(api), { message: helper.fallback })
	})
}
