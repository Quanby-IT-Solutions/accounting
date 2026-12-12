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
				if (name === "@/core/components/brand/qaccounting-brand")
					return load("apps/web/core/components/brand/qaccounting-brand.tsx")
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
	if (typeof node.type === "function") return nodes(node.type(node.props))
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
	assert.equal(identity.BRAND_NAME, "invoices.ph")
	assert.equal(identity.PRODUCT_IDENTITY, "Quanby E-Invoicing — Version 1")
	const { QAccountingBrand } = load("apps/web/core/components/brand/qaccounting-brand.tsx")
	const brand = QAccountingBrand({})
	assert.equal(text(brand).split(identity.PRODUCT_VERSION_LABEL).length - 1, 1)
	assert.ok(text(brand).includes("powered by Quanby Solutions Inc"))
	const logos = nodes(brand).filter(node => node.type === "Image")
	assert.deepEqual(
		logos.map(node => node.props.src),
		["/brand/invoices-ph-horizontal-full.svg", "/brand/invoices-ph-horizontal-reversed.svg"]
	)
	assert.ok(logos.every(node => node.props.alt === identity.BRAND_NAME))
	for (const node of logos) {
		assert.match(readFileSync(resolve(root, `apps/web/public${node.props.src}`), "utf8"), /^<svg /)
	}
	const compact = QAccountingBrand({ compact: true })
	assert.equal(
		nodes(compact).find(node => node.type === "Image").props.src,
		"/brand/invoices-ph-icon-full.svg"
	)
})

for (const mode of ["login", "register"]) {
	test(`the active ${mode} screen identifies Version 1 once without CAS marketing claims`, () => {
		const { AuthPageShell } = load("apps/web/features/auth/components/auth-page-shell.tsx")
		const screen = AuthPageShell({ mode, label: "Authentication", children: "Account form" })
		const visible = text(screen)
		assert.ok(visible.includes(identity.BRAND_IDENTITY))
		assert.ok(
			nodes(screen).some(
				node => node.type === "Image" && node.props.src === "/brand/invoices-ph-horizontal-full.svg"
			)
		)
		assert.equal(visible.split(identity.PRODUCT_VERSION_LABEL).length - 1, 1)
		assert.ok(visible.includes("Quanby Solutions Inc"))
		assert.doesNotMatch(visible, /\bCAS\b|Computerized Accounting|books of accounts|purchases/i)
		if (mode === "login") {
			assert.match(visible, /Keep drafting through downtime/)
			assert.doesNotMatch(visible, /Keep invoicing through downtime/)
		}
	})
}

test("browser and public buyer metadata use the current brand and release", () => {
	const app = metadata("apps/web/app/layout.tsx")
	const buyer = metadata("apps/web/app/(site)/(public)/buyer-invoice/layout.tsx")
	assert.equal(app.title, identity.BRAND_IDENTITY)
	assert.equal(app.applicationName, identity.BRAND_NAME)
	assert.ok(app.description.startsWith(identity.BRAND_IDENTITY))
	assert.ok(app.icons.icon.some(icon => icon.url === "/invoices-ph-icons/favicon.svg"))
	assert.equal(app.icons.apple.url, "/invoices-ph-icons/apple-touch-icon-180.png")
	assert.equal(buyer.title, `Invoice | ${identity.BRAND_IDENTITY}`)
	assert.equal(buyer.robots.index, false)
})

test("the installable app uses the brand color and correctly sized icon files", () => {
	const { default: manifest } = load("apps/web/app/manifest.ts")
	const app = manifest()
	assert.equal(app.name, identity.BRAND_NAME)
	assert.equal(app.short_name, identity.BRAND_NAME)
	assert.equal(app.theme_color, "#0B3C2F")
	assert.equal(app.id, "/")
	assert.equal(app.start_url, "/accounting/sales-invoice")
	assert.equal(app.icons.length, 2)
	for (const icon of app.icons) {
		const png = readFileSync(resolve(root, `apps/web/public${icon.src}`))
		const dimensions = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
		assert.equal(dimensions, icon.sizes)
	}
})

test("the standalone offline shell shows the current brand and release", () => {
	const { offlineShellHtml } = load("apps/web/features/offline/lib/offline-shell.ts")
	const html = offlineShellHtml()
	assert.ok(html.includes(`<title>Saved workspace · ${identity.BRAND_IDENTITY}</title>`))
	assert.ok(html.includes(`aria-label="${identity.BRAND_IDENTITY}"`))
	assert.ok(
		html.includes(
			`<small>${identity.PRODUCT_VERSION_LABEL} · powered by Quanby Solutions Inc</small>`
		)
	)
	assert.ok(html.includes('src="/brand/invoices-ph-horizontal-full.svg"'))
	assert.ok(html.includes('src="/brand/invoices-ph-horizontal-reversed.svg"'))
	assert.ok(html.includes('id="back-to-app"'))
})
