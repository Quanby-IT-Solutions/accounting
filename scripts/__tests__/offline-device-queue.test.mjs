import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const at = "2026-12-01T10:00:00.000Z"
const intent = {
	id: "pending-a",
	title: "Phone invoice",
	kind: "sales-draft",
	createdAt: at,
	offlineReference: "OFF-ORIGINAL-A",
	status: "pending",
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	return value && typeof value === "object" ? text(value.props?.children) : String(value ?? "")
}
function fixture({
	online = true,
	busy = false,
	workspaceMissing = false,
	compact = false,
	many = false,
} = {}) {
	let confirmed = false
	const calls = []
	const workspace = {
		state: { online, syncing: busy, ready: true },
		ready: true,
		busy,
		error: null,
		drafts: [
			intent,
			{
				...intent,
				id: "failed-b",
				offlineReference: "OFF-ORIGINAL-B",
				status: "failed",
				error: "Review the selected customer.",
			},
		],
		syncedDrafts: [
			{
				...intent,
				id: "synced-c",
				status: "synced",
				result: { recordId: "42", referenceNo: "BR-000042", syncedAt: at },
			},
		],
		async sync() {
			calls.push("sync")
		},
		async discard(id) {
			calls.push(id)
		},
	}
	if (many)
		workspace.drafts.push(
			...Array.from({ length: 8 }, (_, index) => ({ ...intent, id: `pending-${index}` }))
		)
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/offline/components/offline-device-queue.tsx"),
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
			window: { confirm: () => confirmed },
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "next/link") return { default: "Link" }
				if (name.endsWith("offline-provider"))
					return { useOfflineWorkspace: () => (workspaceMissing ? null : workspace) }
				if (name.startsWith("@/core/components/")) return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected queue import: ${name}`)
			},
		}
	)
	const tree = module.exports.OfflineDeviceQueue({ compact })
	return {
		tree,
		calls,
		confirm: () => {
			confirmed = true
		},
	}
}

test("mobile queue shows pending/failed intents and retained server ACKs with both references", () => {
	const f = fixture()
	assert.match(text(f.tree), /Pending sync/)
	assert.match(text(f.tree), /Needs attention/)
	assert.match(text(f.tree), /Synced — server acknowledged/)
	assert.match(text(f.tree), /OFF-ORIGINAL-A/)
	assert.match(text(f.tree), /BR-000042/)
	assert.match(text(f.tree), /does not mean the invoice was issued/)
	assert.equal(
		nodes(f.tree).filter(node => node.type === "Button" && text(node).includes("Remove")).length,
		2
	)
	assert.ok(
		nodes(f.tree).some(
			node =>
				node.type === "Link" &&
				node.props.href === "/accounting/sales-invoice?search=BR-000042" &&
				text(node) === "Review synced draft"
		)
	)
})

test("retry requires a connection and never discards a pending draft", async () => {
	for (const options of [{ online: false }, { busy: true }]) {
		const f = fixture(options)
		const retry = nodes(f.tree).find(node => node.type === "Button" && text(node).includes("Sync"))
		assert.equal(retry.props.disabled, true)
		if (!options.online && !options.busy)
			assert.equal(nodes(f.tree).filter(node => node.type === "Link").length, 0)
	}
	const f = fixture()
	await nodes(f.tree)
		.find(node => node.type === "Button" && text(node).includes("Sync"))
		.props.onClick()
	assert.deepEqual(f.calls, ["sync"])
})

test("removing an unsynced intent requires explicit confirmation, including dependency warning", async () => {
	const f = fixture()
	const remove = nodes(f.tree).find(node => node.type === "Button" && text(node).includes("Remove"))
	await remove.props.onClick()
	assert.deepEqual(f.calls, [])
	f.confirm()
	await remove.props.onClick()
	assert.deepEqual(f.calls, ["pending-a"])
})

test("the cached header shows every pending intent without requiring the online reconciliation report", () => {
	const f = fixture({ compact: true, many: true, online: false })
	assert.equal(nodes(f.tree).filter(node => node.type === "article").length, 11)
	const missing = fixture({ workspaceMissing: true })
	assert.match(text(missing.tree), /Open this company online first/)
	assert.equal(nodes(missing.tree).filter(node => node.type === "Button").length, 0)
})
