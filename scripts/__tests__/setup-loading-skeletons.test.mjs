import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const accounting = "apps/web/app/(site)/(workspace)/accounting"
const jsx = (type, props) => ({ type, props })

function load(path, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected skeleton import: ${name}`)
			},
		}
	)
	return module.exports
}

function expand(value) {
	if (Array.isArray(value)) return value.flatMap(expand)
	if (!value || typeof value !== "object") return []
	if (typeof value.type === "function") return expand(value.type(value.props))
	return [value, ...expand(value.props?.children)]
}

const { Skeleton } = load("apps/web/core/components/ui/skeleton.tsx", {
	"@/core/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
})
const { DataTableSkeleton } = load("apps/web/core/components/data-table/data-table-skeleton.tsx", {
	"@/core/components/ui/skeleton": { Skeleton },
	"@/core/components/ui/table": Object.fromEntries(
		["Table", "TableBody", "TableCell", "TableHead", "TableHeader", "TableRow"].map(name => [
			name,
			name,
		])
	),
})
const { TableSkeletonRows } = load(`${accounting}/components/table-skeleton-rows.tsx`, {
	"@/core/components/ui/skeleton": { Skeleton },
})

function setup(onboarding) {
	return load(`${accounting}/components/setup-loading-skeleton.tsx`, {
		"@/core/components/brand/qaccounting-brand": { QAccountingBrand: "QAccountingBrand" },
		"@/core/components/data-table/data-table-skeleton": { DataTableSkeleton },
		"@/core/components/ui/skeleton": { Skeleton },
		"@/core/components/psms-module-page": {
			PsmsModulePage: props =>
				jsx("WorkspacePage", { children: [jsx("h1", { children: props.title }), props.children] }),
		},
		"./setup-onboarding-context": { useSetupOnboardingMode: () => onboarding },
	}).SetupLoadingSkeleton
}

test("setup loaders follow onboarding context and own a single page header and loading announcement", () => {
	for (const onboarding of [true, false]) {
		for (const variant of ["profile", "accounts", "tax", "template", "opening"]) {
			const nodes = expand(setup(onboarding)({ variant }))
			assert.equal(
				nodes.filter(node => node.props.role === "status").length,
				1,
				`${variant}/${onboarding}: one announcement`
			)
			assert.equal(nodes.filter(node => node.type === "h1").length, 1)
			assert.equal(nodes.filter(node => node.type === "main").length, onboarding ? 1 : 0)
			assert.equal(nodes.filter(node => node.type === "WorkspacePage").length, onboarding ? 0 : 1)
			assert.equal(
				nodes.filter(node => ["button", "input", "select", "a"].includes(node.type)).length,
				0,
				"loading placeholders cannot submit or navigate"
			)
		}
	}
})

test("company, tax, account, template and opening loaders reserve their actual distinct page structures", () => {
	const onboard = setup(true),
		workspace = setup(false)
	const companyForm = expand(onboard({ variant: "profile" }))
	assert.ok(companyForm.some(node => node.props["data-loading-layout"] === "company-form"))
	assert.equal(companyForm.filter(node => node.type === "aside").length, 1)
	const companySummary = expand(workspace({ variant: "profile" }))
	assert.ok(companySummary.some(node => node.props["data-loading-layout"] === "company-summary"))
	assert.equal(companySummary.filter(node => node.type === "aside").length, 0)
	for (const [variant, columns] of [
		["accounts", 8],
		["tax", 9],
		["opening", 6],
	]) {
		const nodes = expand(onboard({ variant }))
		assert.equal(nodes.filter(node => node.type === "TableHead").length, columns)
		assert.equal(
			nodes.some(node => node.props["data-loading-layout"] === "preset-prompt"),
			variant !== "opening"
		)
	}
	assert.ok(
		expand(onboard({ variant: "template" })).some(
			node => node.props["data-loading-layout"] === "invoice-document"
		)
	)
	assert.ok(
		expand(onboard({ variant: "opening" })).some(
			node => node.props["data-loading-layout"] === "balance-totals"
		)
	)
})

test("table placeholders preserve requested columns and rows and remain silent when nested", () => {
	const table = expand(DataTableSkeleton({ columnCount: 9, rowCount: 4 }))
	assert.equal(table.filter(node => node.type === "TableHead").length, 9)
	assert.equal(table.filter(node => node.type === "TableCell").length, 36)
	assert.equal(table.filter(node => node.props.role === "status").length, 1)
	assert.ok(
		table.some(node => node.props["aria-hidden"] === "true" && node.props.inert === true),
		"the real table viewport cannot receive focus while its placeholders are hidden"
	)
	assert.equal(
		expand(DataTableSkeleton({ columnCount: 6, rowCount: 3, announce: false })).filter(
			node => node.props.role === "status"
		).length,
		0
	)
	const rows = expand(TableSkeletonRows({ columnCount: 14, rowCount: 3 }))
	assert.equal(rows.filter(node => node.type === "td").length, 42)
	assert.equal(
		rows.filter(node => node.type === "tr" && node.props["aria-hidden"] === "true").length,
		3
	)
	assert.equal(rows.filter(node => node.props.role === "status").length, 0)
})

test("every individual placeholder is hidden from assistive technology and respects reduced motion", () => {
	for (const node of expand(setup(true)({ variant: "profile" })).filter(
		node => node.props["data-slot"] === "skeleton"
	)) {
		assert.equal(node.props["aria-hidden"], "true")
		assert.match(node.props.className, /motion-reduce:animate-none/)
	}
})

test("each setup route selects its own skeleton family", () => {
	for (const [route, expected] of [
		["company-profile", "profile"],
		["chart-of-accounts", "accounts"],
		["tax-configuration", "tax"],
		["receipt-template", "template"],
		["opening-trial-balance", "opening"],
	]) {
		const page = load(`${accounting}/${route}/loading.tsx`, {
			"../components/setup-loading-skeleton": { SetupLoadingSkeleton: "SetupLoadingSkeleton" },
		}).default()
		assert.equal(page.props.variant, expected)
	}
})

test("module loaders retain body-only defaults and allow standalone pages to request their header", () => {
	const { ModuleLoadingSkeleton } = load(
		"apps/web/features/gam/components/module-loading-skeleton.tsx",
		{
			"@/core/components/loading/workspace-route-skeleton": {
				WorkspaceRouteSkeleton: "WorkspaceRouteSkeleton",
			},
		}
	)
	assert.equal(ModuleLoadingSkeleton().props.contentOnly, true)
	assert.equal(ModuleLoadingSkeleton({ contentOnly: false }).props.contentOnly, false)
})

test("standalone module loading returns request full page chrome; nested loaders keep the existing header", () => {
	function files(directory) {
		return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
			const path = resolve(directory, entry.name)
			return entry.isDirectory() ? files(path) : entry.name.endsWith(".tsx") ? [path] : []
		})
	}
	const standalone = []
	for (const file of [
		...files(resolve(root, "apps/web/app")),
		...files(resolve(root, "apps/web/features")),
	]) {
		const source = readFileSync(file, "utf8")
		if (!source.includes("<ModuleLoadingSkeleton")) continue
		const parsed = ts.createSourceFile(
			file,
			source,
			ts.ScriptTarget.Latest,
			true,
			ts.ScriptKind.TSX
		)
		function visit(node) {
			if (
				ts.isJsxSelfClosingElement(node) &&
				node.tagName.getText(parsed) === "ModuleLoadingSkeleton"
			) {
				let parent = node.parent,
					nested = false
				while (parent && !ts.isReturnStatement(parent) && !ts.isArrowFunction(parent)) {
					if (
						ts.isJsxElement(parent) &&
						parent.openingElement.tagName.getText(parsed) === "PsmsModulePage"
					)
						nested = true
					parent = parent.parent
				}
				const mode = node.attributes.properties.find(
					attribute =>
						ts.isJsxAttribute(attribute) && attribute.name.getText(parsed) === "contentOnly"
				)
				if (!nested) {
					standalone.push(file)
					assert.equal(
						mode?.initializer?.expression?.kind,
						ts.SyntaxKind.FalseKeyword,
						`${file} needs its own page header while loading`
					)
				}
			}
			ts.forEachChild(node, visit)
		}
		visit(parsed)
	}
	assert.ok(standalone.some(file => file.endsWith("/accounting/task-manager/page.tsx")))
	assert.ok(standalone.some(file => file.endsWith("/reports/rsmi/page.tsx")))
})
