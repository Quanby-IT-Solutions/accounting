import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })

function load(path, imports = {}, globals = {}) {
	if (path === "packages/contracts/src/receipt-template.ts")
		return loadContractModule("receipt-template.ts")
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
			...globals,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected adjustment output import: ${name}`)
			},
		}
	)
	return module.exports
}

const template = load("packages/contracts/src/receipt-template.ts")
const series = load("packages/contracts/src/adjustment-series.ts")
const expectedNotice = "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"

function fixture(documentType, fail = false, documentOverrides = {}) {
	const events = []
	const html = []
	const document = {
		id: 41,
		documentType,
		documentNo: "ADJ-TEST-0041",
		originalDocumentNo: "SI-TEST-0001",
		issuedAt: "2026-11-28T01:00:00.000Z",
		printCount: 1,
		originalSnapshot: {
			transactionDate: "2026-11-01T00:00:00.000Z",
			customer: { name: "Test buyer" },
			itemLines: [{ description: "Test <item>", quantity: "1", netAmount: "100.00" }],
			totals: { netAmount: "100.00" },
		},
		adjustmentSnapshot: { reason: "Test adjustment", adjustmentAmount: "25.00" },
		...documentOverrides,
	}
	const popup = {
		document: {
			open: () => events.push("open document"),
			write: value => html.push(value),
			close: () => events.push("close document"),
		},
		focus: () => events.push("focus"),
		print: () => events.push("print"),
		close: () => events.push("close popup"),
	}
	const { AdjustmentDocumentActions } = load(
		"apps/web/features/adjustment-documents/components/adjustment-document-actions.tsx",
		{
			"@repo/contracts/receipt-template": template,
			"@repo/contracts/src/adjustment-series": series,
			"@/core/components/ui/button": { Button: "Button" },
			"@/features/adjustment-documents/api/use-adjustment-documents": {
				useAdjustmentDocumentQuery: () => ({ data: document }),
				useRecordAdjustmentDocumentOutputMutation: () => ({
					isPending: false,
					mutateAsync: async payload => {
						events.push({ output: payload })
						if (fail) throw new Error("Output could not be recorded")
					},
				}),
			},
		},
		{ window: { open: () => popup } }
	)
	const tree = AdjustmentDocumentActions({ documentId: document.id })
	return { buttons: tree.props.children, events, html }
}

for (const documentType of [
	"void",
	"refund",
	"sales_return",
	"cancelled_sale",
	"correction",
	"debit_memo",
	"offline_sync",
]) {
	test(`${documentType} print and PDF export share a mandatory conspicuous face notice`, async () => {
		assert.equal(template.SUPPLEMENTARY_DOCUMENT_INPUT_TAX_NOTICE, expectedNotice)
		const output = fixture(documentType)
		for (const [index, action] of ["print", "export"].entries()) {
			await output.buttons[index].props.onClick()
			const recorded = output.events.filter(event => typeof event === "object").at(-1).output
			assert.equal(recorded.id, 41)
			assert.equal(recorded.action, action)
			const html = output.html.at(-1)
			assert.ok(
				html.includes(`<div class="input-tax-notice"><strong>${expectedNotice}</strong></div>`)
			)
			assert.equal(html.split(expectedNotice).length - 1, 1)
			assert.match(html, /\.input-tax-notice\{[^}]*font-size:14px[^}]*font-weight:800/)
			assert.ok(
				html.indexOf(`<strong>${expectedNotice}</strong>`) < html.indexOf('<div class="adjusts">')
			)
			assert.match(html, /Reference Invoice No\. SI-TEST-0001/)
			assert.match(html, /Invoice Date/)
			assert.match(html, /class="reference-invoice"/)
			assert.ok(html.indexOf("Reference Invoice No.") < html.indexOf('<div class="footer">'))
			assert.ok(
				html.indexOf(`<strong>${expectedNotice}</strong>`) < html.indexOf('<div class="footer">')
			)
			assert.equal(output.events.at(-1), "print")
		}
		assert.equal(
			output.html[0],
			output.html[1],
			"Print and Export PDF use the same complete document"
		)
	})
}

test("offline synchronization does not invent a numbered adjustment for a provisional invoice draft", () => {
	const source = readFileSync(
		resolve(root, "apps/web/features/offline/lib/offline-shell.ts"),
		"utf8"
	)
	assert.doesNotMatch(source, /Offline sync adjustment/)
})

test("an adjustment prints the original invoice terminal and MIN", async () => {
	const output = fixture("void", false, {
		documentNo: "VD-000000000024",
		originalDocumentNo: "000000000067",
		originalSnapshot: {
			transactionDate: "2026-11-30T02:00:00.000Z",
			customer: { name: "Test buyer" },
			terminal: { code: "HO-POS-01", machineIdentificationNo: "MIN-HO-0001" },
			itemLines: [],
			totals: { netAmount: "100.00" },
		},
	})
	await output.buttons[0].props.onClick()
	const html = output.html.at(-1)
	assert.match(html, /Terminal \/ MIN/)
	assert.match(html, /HO-POS-01 \/ MIN-HO-0001/)
	assert.doesNotMatch(html, /HO-POS-01 \/ -/)
	assert.doesNotMatch(html, /- \/ MIN-HO-0001/)
})

test("a credit memo lists only the credited line and labels the original invoice total", async () => {
	const output = fixture("sales_return", false, {
		originalDocumentNo: "000000000059",
		originalSnapshot: {
			transactionDate: "2026-11-01T00:00:00.000Z",
			customer: { name: "Test buyer" },
			itemLines: [
				{ lineNo: 1, description: "USB-C cable", quantity: "1", netAmount: "850.00" },
				{ lineNo: 2, description: "TEST Fresh vegetables", quantity: "2", netAmount: "200.00" },
			],
			totals: { netAmount: "1050.00" },
		},
		adjustmentSnapshot: {
			reason: "Returned vegetables",
			adjustmentAmount: "200.00",
			creditedLines: [
				{
					lineNo: 2,
					description: "TEST Fresh vegetables",
					unit: "kg",
					quantity: "2",
					unitPrice: "100.00",
					discountAmount: "0.00",
					outputVatAmount: "0.00",
					netAmount: "200.00",
				},
			],
		},
	})
	await output.buttons[1].props.onClick()
	const html = output.html.at(-1)
	assert.match(html, /TEST Fresh vegetables/)
	assert.match(html, /Qty credited/)
	assert.match(html, /Amount credited/)
	assert.match(html, /Original invoice total/)
	assert.doesNotMatch(html, /USB-C cable/)
	assert.doesNotMatch(html, /Original net total/)
})

test("the supplementary notice preserves source escaping and does not permit an unrecorded output", async () => {
	const output = fixture("sales_return")
	await output.buttons[0].props.onClick()
	assert.match(output.html[0], /Test &lt;item&gt;/)
	assert.doesNotMatch(output.html[0], /Test <item>/)
	const rejected = fixture("correction", true)
	await rejected.buttons[1].props.onClick()
	assert.deepEqual(rejected.html, [])
	assert.equal(rejected.events.includes("print"), false)
	assert.equal(rejected.events.at(-1), "close popup")
})

test("an amount-only credit prints zero returned units, captured seller and software identity without changing saved evidence", async () => {
	const snapshots = {
		originalSnapshot: {
			seller: {
				registeredName: "Captured <Seller>",
				tin: "123456789",
				address: "Captured address",
			},
			customer: { name: "Original buyer" },
			transactionDate: "2026-11-01",
			totals: { netAmount: "1120.00" },
		},
		adjustmentSnapshot: {
			memoKind: "price_reduction",
			softwareIdentity: "Quanby E-Invoicing — Version 1",
			reason: "Agreed price reduction",
			adjustmentAmount: "112.00",
			vatReversal: "12.00",
			creditedLines: [
				{
					lineNo: 1,
					description: "Original item",
					unit: "unit",
					quantity: "0.0000",
					unitPrice: "1120.00",
					netAmount: "112.00",
					outputVatAmount: "12.00",
				},
			],
		},
	}
	const before = JSON.stringify(snapshots)
	const output = fixture("sales_return", false, snapshots)
	await output.buttons[1].props.onClick()
	const html = output.html[0]
	assert.match(html, /AMOUNT REDUCTION — NO GOODS RETURNED/)
	assert.match(html, /Returned quantity \(none\)/)
	assert.match(html, /0 \(amount only\)/)
	assert.match(html, /Captured &lt;Seller&gt;/)
	assert.match(html, /Generated by Quanby E-Invoicing — Version 1/)
	assert.match(html, /Agreed price reduction/)
	assert.equal(JSON.stringify(snapshots), before)
})

test("legacy adjustment output does not invent current software or seller identity", async () => {
	const output = fixture("sales_return")
	await output.buttons[0].props.onClick()
	assert.doesNotMatch(output.html[0], /Generated by|ISSUING SELLER|NO GOODS RETURNED/)
})
