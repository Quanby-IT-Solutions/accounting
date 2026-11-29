import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = ts.transpileModule(
	readFileSync(resolve(root, "apps/web/features/offline/lib/offline-queue.ts"), "utf8"),
	{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText
const module = { exports: {} }
new Function("module", "exports", source)(module, module.exports)
const {
	applyOptimistic,
	collectTempIds,
	replayOrder,
	rewriteTempIds,
	rollbackOptimistic,
	serverRecordId,
	tempIdFor,
} = module.exports

test("offline changes replay in creation order and map temporary ids", () => {
	const first = tempIdFor("11111111-1111-4111-8111-111111111111")
	const second = tempIdFor("22222222-2222-4222-8222-222222222222")
	const queued = replayOrder([
		{ id: "b", createdAt: "2026-11-29T02:00:00.000Z", body: { invoiceId: second } },
		{ id: "a", createdAt: "2026-11-29T01:00:00.000Z", body: { customerId: 1 } },
	])
	assert.deepEqual(
		queued.map(item => item.id),
		["a", "b"]
	)
	const ids = new Map([[first, "42"]])
	const payment = rewriteTempIds({ invoiceId: first, amount: "100.00" }, ids)
	assert.deepEqual(payment, { invoiceId: "42", amount: "100.00" })
	assert.deepEqual(
		new Set(collectTempIds({ invoiceId: second, note: first })),
		new Set([first, second])
	)
	assert.equal(serverRecordId({ record: { id: 77 } }), "77")
})

test("an optimistic create shows immediately and discard removes only that row", () => {
	const tempId = tempIdFor("33333333-3333-4333-8333-333333333333")
	const original = { records: [{ id: 1, name: "Saved" }] }
	const shown = applyOptimistic(original, {
		method: "POST",
		tempId,
		body: { name: "Walk-in", invoiceNo: "OFF-LOCAL" },
	})
	assert.deepEqual(shown.records[0], {
		name: "Walk-in",
		invoiceNo: "OFF-LOCAL",
		id: tempId,
		pendingSync: true,
	})
	assert.deepEqual(shown.records[1], original.records[0])
	assert.deepEqual(
		rollbackOptimistic(shown, {
			method: "POST",
			tempId,
			body: { name: "Walk-in", invoiceNo: "OFF-LOCAL" },
		}),
		original
	)
})
