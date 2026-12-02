import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const names = new Proxy({}, { get: (_, name) => name })
function load(path) {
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
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "@repo/contracts/product-identity")
					return load("packages/contracts/src/product-identity.ts")
				if (name === "next/image") return { default: "Image" }
				if (name === "next/link") return { default: "Link" }
				if (name === "@/core/lib/utils")
					return { cn: (...values) => values.filter(Boolean).join(" ") }
				if (name === "./login-page-shell")
					return load("apps/web/features/auth/components/login-page-shell.tsx")
				if (name === "./auth-theme-controls") return { AuthThemeControls: "AuthThemeControls" }
				if (name === "@/features/landing/components/qas-hero") return { QasHero: "QasHero" }
				if (name === "./offline-runtime") return { offlineRuntimeSource: () => "" }
				if (name.endsWith(".module.css")) return { default: names }
				throw new Error(`Unexpected product identity import: ${name}`)
			},
		}
	)
	return module.exports
}
const identity = load("packages/contracts/src/product-identity.ts")
function text(node) {
	if (Array.isArray(node)) return node.map(text).join("")
	if (node === null || node === undefined || typeof node === "boolean") return ""
	if (typeof node !== "object") return String(node)
	if (typeof node.type === "function") return text(node.type(node.props))
	return text(node.props?.children)
}
function nodes(node) {
	if (Array.isArray(node)) return node.flatMap(nodes)
	if (!node || typeof node !== "object") return []
	return [node, ...nodes(node.props?.children)]
}
function metadata(path) {
	const source = ts.createSourceFile(
		path,
		readFileSync(resolve(root, path), "utf8"),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX
	)
	for (const statement of source.statements) {
		if (!ts.isVariableStatement(statement)) continue
		const declaration = statement.declarationList.declarations.find(
			value => value.name.getText(source) === "metadata"
		)
		if (declaration)
			return vm.runInNewContext(`(${declaration.initializer.getText(source)})`, identity)
	}
	assert.fail(`No metadata in ${path}`)
}

test("the active workspace brand presents the exact product name and one Version 1 label", () => {
	const { QAccountingBrand } = load("apps/web/core/components/brand/qaccounting-brand.tsx")
	const brand = QAccountingBrand({})
	assert.ok(text(brand).includes(identity.PRODUCT_NAME))
	assert.equal(text(brand).split(identity.PRODUCT_VERSION_LABEL).length - 1, 1)
	assert.ok(text(brand).includes("powered by Quanby Solutions Inc"))
	assert.equal(
		nodes(brand).find(node => node.type === "Image").props.src,
		"/quanby-e-invoicing-mark.svg"
	)
	const compact = QAccountingBrand({ compact: true })
	assert.equal(
		nodes(compact).find(node => node.type === "Image").props.alt,
		identity.PRODUCT_IDENTITY
	)
})

for (const mode of ["login", "register"]) {
	test(`the active ${mode} screen identifies Version 1 once without CAS marketing claims`, () => {
		const { AuthPageShell } = load("apps/web/features/auth/components/auth-page-shell.tsx")
		const visible = text(AuthPageShell({ mode, label: "Authentication", children: "Account form" }))
		assert.ok(visible.includes(identity.PRODUCT_IDENTITY))
		assert.equal(visible.split(identity.PRODUCT_VERSION_LABEL).length - 1, 1)
		assert.ok(visible.includes("Quanby Solutions Inc"))
		assert.doesNotMatch(visible, /\bCAS\b|Computerized Accounting|books of accounts|purchases/i)
		if (mode === "login") {
			assert.match(visible, /Keep drafting through downtime/)
			assert.doesNotMatch(visible, /Keep invoicing through downtime/)
		}
	})
}

test("browser and public buyer metadata use the same current product release identity", () => {
	const app = metadata("apps/web/app/layout.tsx")
	const buyer = metadata("apps/web/app/(site)/(public)/buyer-invoice/layout.tsx")
	assert.equal(app.title, identity.PRODUCT_IDENTITY)
	assert.equal(app.applicationName, identity.PRODUCT_IDENTITY)
	assert.ok(app.description.startsWith(identity.PRODUCT_IDENTITY))
	assert.equal(buyer.title, `Invoice | ${identity.PRODUCT_IDENTITY}`)
	assert.equal(buyer.robots.index, false)
})

test("the standalone offline shell shows the release without changing its browser protocol or product mark", () => {
	const { offlineShellHtml } = load("apps/web/features/offline/lib/offline-shell.ts")
	const html = offlineShellHtml()
	assert.ok(html.includes(`<title>Saved workspace · ${identity.PRODUCT_IDENTITY}</title>`))
	assert.ok(
		html.includes(
			`<strong>${identity.PRODUCT_NAME}</strong><small>${identity.PRODUCT_VERSION_LABEL} · powered by Quanby Solutions Inc</small>`
		)
	)
	assert.ok(html.includes('src="/quanby-e-invoicing-mark.svg"'))
	assert.ok(html.includes('id="back-to-app"'))
})
