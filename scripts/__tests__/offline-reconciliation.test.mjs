import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	if (!value || typeof value !== "object") return String(value ?? "")
	return text(value.props?.children)
}
function fixture({ error = false } = {}) {
	let options
	const report = {
		isLoading: false,
		isError: error,
		data: {
			invoices: [
				{
					id: 1,
					invoiceNo: "BR-001",
					finalNumber: "LEGACY-002",
					offlineReference: "OFF-ORIGINAL",
					provisionalNumber: "999",
					reviewReasons: ["Saved acknowledgment number differs from the server invoice number."],
				},
			],
			notices: [
				{
					id: 2,
					documentName: "<img src=x onerror=bad()>",
					documentNo: "<script>bad()</script>",
					provisionalNumber: "999",
					reason: "<svg onload=bad()>",
					salesInvoiceId: 1,
				},
			],
		},
	}
	const printed = []
	const popup = {
		document: {
			title: "",
			body: { append: (...elements) => printed.push(...elements) },
			createElement: tag => ({ tag, textContent: "" }),
		},
		focus() {},
		print() {},
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/app/(site)/(workspace)/accounting/offline-reconciliation/page.tsx"),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			window: { open: () => popup },
			require(name) {
				if (name === "next/link") return { default: "Link" }
				if (name.endsWith("offline-device-queue"))
					return { OfflineDeviceQueue: "OfflineDeviceQueue" }
				if (name.endsWith("invoice-reconciliation-diagnostics"))
					return { InvoiceReconciliationDiagnostics: "InvoiceReconciliationDiagnostics" }
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "react") return { useState: value => [value, () => {}] }
				if (name === "@tanstack/react-query")
					return {
						useQuery: value => {
							options = value
							return report
						},
						useQueryClient: () => ({}),
					}
				if (name.endsWith("offline-provider"))
					return { useOfflineWorkspace: () => ({ drafts: [] }) }
				if (name.endsWith("orpc/client"))
					return {
						orpc: {
							einvoiceFunctional: {
								offlineReconciliation: { queryOptions: () => ({ queryKey: ["reconciliation"] }) },
							},
						},
					}
				if (name === "@repo/contracts/offline-serial-reconcile")
					return { OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME: "Historical adjustment notices" }
				if (name.startsWith("@/core/components/") || name.endsWith("finance-summary-strip"))
					return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected reconciliation import: ${name}`)
			},
		}
	)
	const tree = module.exports.default()
	return { tree, options, printed, report }
}

test("shows modern local provenance, authoritative server number, and explicit human review reason", () => {
	const f = fixture()
	const rendered = text(f.tree)
	assert.match(rendered, /OFF-ORIGINAL/)
	assert.match(rendered, /BR-001/)
	assert.match(rendered, /Saved acknowledgment number differs/)
	assert.match(rendered, /Local records only/)
	const invoiceRow = nodes(f.tree).find(
		node => node.type === "TableRow" && text(node).includes("OFF-ORIGINAL")
	)
	assert.equal(invoiceRow.props.children[1].props.children, "BR-001")
	const review = nodes(f.tree).find(node => text(node) === "Review incomplete drafts")
	assert.equal(
		review?.props.render.props.href,
		"/accounting/sales-invoice?status=incomplete_drafts"
	)
})

test("a failed live review does not display cached ACKs or historical notices as current", () => {
	const f = fixture({ error: true })
	assert.doesNotMatch(text(f.tree), /OFF-ORIGINAL|<script>/)
	assert.match(text(f.tree), /could not be loaded/)
	assert.equal(f.options.networkMode, "always")
	assert.equal(f.options.retry, false)
})

test("printing recorded human fields uses text nodes rather than executable markup", () => {
	const f = fixture()
	const print = nodes(f.tree).find(node => node.type === "Button" && text(node) === "View / print")
	assert.ok(print)
	print.props.onClick()
	assert.ok(f.printed.some(element => element.textContent.includes("<svg onload=bad()>")))
	assert.ok(f.printed.every(element => !Object.hasOwn(element, "innerHTML")))
})
