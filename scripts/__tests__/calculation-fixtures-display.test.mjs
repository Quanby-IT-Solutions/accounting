// FND-5. The web shows server amounts with formatInvoiceReportMoney
// (invoice-report-panel.tsx). Every display string in the server-produced
// calculation fixtures (packages/contracts/fixtures/calculation/) must come
// out of that function unchanged, so the web and the mobile app (which runs
// the same fixtures through money.dart) show the server's amounts the same
// way, to the centavo.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const file = "apps/web/features/sales-invoice-official-receipt/components/invoice-report-panel.tsx"
const source = ts.createSourceFile(
	file,
	readFileSync(resolve(root, file), "utf8"),
	ts.ScriptTarget.Latest,
	true,
	ts.ScriptKind.TSX
)
const helper = source.statements.find(
	node => ts.isFunctionDeclaration(node) && node.name?.text === "formatInvoiceReportMoney"
)
assert.ok(helper, "formatInvoiceReportMoney is no longer in invoice-report-panel.tsx")
const loaded = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(helper.getText(source), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module: loaded, exports: loaded.exports, Intl, BigInt }
)
const formatInvoiceReportMoney = loaded.exports.formatInvoiceReportMoney

const dir = resolve(root, "packages/contracts/fixtures/calculation")
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))
const cases = manifest.categories.flatMap(
	category => JSON.parse(readFileSync(join(dir, category.file), "utf8")).cases
)

/** The value at a fixture path such as "lines[0].vatAmount". */
function at(value, path) {
	return path
		.replace(/\[(\d+)\]/g, ".$1")
		.split(".")
		.reduce((node, key) => node?.[key], value)
}

test("the fixtures have display strings to check", () => {
	const shown = cases.filter(item => !item.error)
	assert.ok(shown.length >= 20)
	assert.ok(shown.every(item => Object.keys(item.display ?? {}).length > 0))
})

for (const item of cases.filter(entry => !entry.error)) {
	test(`${item.id}: the web shows every amount exactly as the fixture`, () => {
		for (const [path, expected] of Object.entries(item.display)) {
			const amount = at(item.expected, path)
			assert.equal(typeof amount, "string", `${item.id} ${path}`)
			assert.equal(formatInvoiceReportMoney(amount), expected, `${item.id} ${path}`)
		}
	})
}
