import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = ts.transpileModule(
	readFileSync(
		resolve(root, "apps/web/features/invoice-setup/components/invoice-setup-overview.tsx"),
		"utf8"
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}
).outputText
const directory = {
	ready: true,
	canWrite: true,
	actorBranchId: null,
	branches: [
		{ id: 1, code: "000", name: "Head Office" },
		{ id: 2, code: "002", name: "Current branch" },
	],
	series: [
		{
			branchCode: "000",
			documentType: "sales_invoice",
			prefix: "OTHER-",
			startNo: 1,
			nextNo: 82,
			endNo: 500,
			lastIssued: 81,
		},
		{
			branchCode: "002",
			documentType: "sales_invoice",
			prefix: "CURRENT-",
			startNo: 10,
			nextNo: 12,
			endNo: 20,
			lastIssued: 11,
		},
	],
}
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function text(value) {
	return Array.isArray(value)
		? value.map(text).join(" ")
		: value && typeof value === "object"
			? text(value.props?.children)
			: value == null || typeof value === "boolean"
				? ""
				: String(value)
}
function mount({
	data = structuredClone(directory),
	query = {},
	props = {},
	companyId = "seller",
} = {}) {
	const effects = [],
		access = [],
		options = []
	let retries = 0
	const module = { exports: {} }
	const jsx = (type, props) => ({ type, props: props ?? {} })
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "react") return { useEffect: callback => effects.push(callback) }
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
			if (name === "next/link") return { default: "Link" }
			if (name === "@tanstack/react-query")
				return {
					useQuery: input => {
						options.push(input)
						return {
							data,
							isLoading: false,
							isFetching: false,
							isError: false,
							refetch: () => {
								retries++
							},
							...query,
						}
					},
				}
			if (name === "@/core/components/ui/button")
				return { Button: "Button", buttonVariants: () => "button" }
			if (name === "@/core/lib/api-error")
				return { getApiErrorMessage: (_error, fallback) => fallback }
			if (name === "@/services/orpc/client")
				return {
					orpc: {
						einvoiceFunctional: {
							branchDirectory: {
								queryOptions: () => ({ queryKey: ["branch-directory"] }),
							},
						},
					},
				}
			if (name.endsWith("branch-workspaces-provider"))
				return {
					useOptionalBranchWorkspaces: () => ({
						identity: { companyId },
						branchId: 2,
					}),
				}
			throw new Error(`Unexpected dependency: ${name}`)
		},
	})
	const tree = module.exports.InvoiceSetupOverview({
		companyId: "seller",
		companyName: "Current seller",
		invoiceNumberDigits: 12,
		onWriteAccessChange: value => access.push(value),
		...props,
	})
	const cleanups = effects.map(effect => effect())
	return {
		tree,
		access,
		options,
		retry: () =>
			nodes(tree)
				.find(node => node.type === "Button")
				?.props.onClick(),
		get retries() {
			return retries
		},
		unmount: () => cleanups.forEach(cleanup => cleanup?.()),
	}
}

test("only the selected branch's saved serials are displayed without changing counters", () => {
	const data = structuredClone(directory),
		before = structuredClone(data)
	const page = mount({ data })
	assert.deepEqual(page.access, [true])
	assert.match(text(page.tree), /Current seller/)
	assert.match(text(page.tree), /002 · Current branch/)
	assert.match(text(page.tree), /CURRENT-/)
	assert.match(text(page.tree), /000000000012/)
	assert.match(text(page.tree), /000000000010.*000000000020/)
	assert.doesNotMatch(text(page.tree), /OTHER-|000000000082/)
	assert.deepEqual(data, before)
	page.unmount()
	assert.deepEqual(page.access, [true, false])
})

for (const [name, input] of [
	["staff", { data: { ...directory, canWrite: false } }],
	["read-only workspace", { props: { readOnly: true } }],
	["failed permission refresh", { query: { isError: true } }],
	["different company", { companyId: "other-seller" }],
]) {
	test(`${name} cannot enable setup writes or editing links`, () => {
		const page = mount(input)
		assert.deepEqual(page.access, [false])
		assert.equal(nodes(page.tree).filter(node => node.type === "Link").length, 0)
		if (name === "different company") {
			assert.equal(page.options[0].enabled, false)
			assert.doesNotMatch(text(page.tree), /CURRENT-|Current branch/)
		}
	})
}

test("a verified administrator keeps settings navigation during refresh while setup writes stay blocked", () => {
	const page = mount({ query: { isFetching: true } })
	assert.deepEqual(page.access, [false])
	assert.deepEqual(
		nodes(page.tree)
			.filter(node => node.type === "Link")
			.map(node => node.props.href),
		[
			"/accounting/sales-invoice",
			"/accounting/company-profile",
			"/accounting/tax-configuration",
			"/settings/branches",
		]
	)
	assert.match(text(page.tree), /Refreshing saved branch settings/)
	assert.doesNotMatch(text(page.tree), /Administrator access required/)
})

test("an initial setup permission read shows verification instead of an administrator denial", () => {
	const page = mount({
		data: undefined,
		query: { data: undefined, isLoading: true, isFetching: true },
	})
	assert.deepEqual(page.access, [false])
	assert.equal(nodes(page.tree).filter(node => node.type === "Link").length, 0)
	assert.match(text(page.tree), /Checking setup access/)
	assert.doesNotMatch(text(page.tree), /Administrator access required/)
})

test("a failed permission check shows retry guidance without claiming the administrator was denied", () => {
	const page = mount({ query: { isError: true } })
	assert.deepEqual(page.access, [false])
	assert.match(text(page.tree), /Setup access could not be verified/)
	assert.doesNotMatch(text(page.tree), /Administrator access required/)
	assert.equal(nodes(page.tree).filter(node => node.type === "Link").length, 0)
})

test("a confirmed staff denial and read-only workspace have distinct truthful explanations", () => {
	assert.match(
		text(mount({ data: { ...directory, canWrite: false } }).tree),
		/Administrator access required/
	)
	const readOnly = mount({ props: { readOnly: true } })
	assert.match(text(readOnly.tree), /This workspace is read-only/)
	assert.doesNotMatch(text(readOnly.tree), /Administrator access required/)
})

test("failed setup reads provide a retry without creating or resetting a series", () => {
	const page = mount({ query: { isError: true } })
	assert.match(text(page.tree), /Unable to verify invoice setup access/)
	page.retry()
	assert.equal(page.retries, 1)
	assert.deepEqual(page.access, [false])
})

test("a company not yet configured has one profile entry point without enabling template writes", () => {
	const page = mount({ companyId: null, props: { companyId: "", companyName: "" } })
	assert.deepEqual(page.access, [false])
	assert.equal(page.options[0].enabled, false)
	assert.match(text(page.tree), /Set up the company profile first/)
	const links = nodes(page.tree).filter(node => node.type === "Link")
	assert.equal(links.length, 1)
	assert.equal(links[0].props.href, "/accounting/company-profile")
})
