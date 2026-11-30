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
	dependentMutationIds,
	rollbackOptimistic,
	serverRecordId,
	tempIdFor,
	unmappedTempIds,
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

test("a later change waits for the temporary id it depends on, and discard removes that chain", () => {
	const invoice = tempIdFor("44444444-4444-4444-8444-444444444444")
	const payment = tempIdFor("55555555-5555-4555-8555-555555555555")
	const ids = new Map([[invoice, "42"]])
	assert.deepEqual(unmappedTempIds({ invoiceId: invoice, amount: "10.00" }, new Map()), [invoice])
	assert.deepEqual(unmappedTempIds({ invoiceId: invoice, amount: "10.00" }, ids), [])
	assert.deepEqual(
		dependentMutationIds(
			[
				{ id: "invoice", tempId: invoice, body: { customerId: 1 } },
				{
					id: "post",
					tempId: tempIdFor("66666666-6666-4666-8666-666666666666"),
					body: { id: invoice },
				},
				{ id: "payment", tempId: payment, body: { invoiceId: invoice, amount: "10.00" } },
				{
					id: "other",
					tempId: tempIdFor("77777777-7777-4777-8777-777777777777"),
					body: { name: "Note" },
				},
			],
			"invoice"
		).sort(),
		["invoice", "payment", "post"]
	)
})
