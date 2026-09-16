import assert from "node:assert/strict"
import test from "node:test"

import { createDBClient } from "../dist/client.js"

test("repeated requests and module reloads share a bounded database pool", async () => {
	const url = "postgresql://localhost/quanby_pool_unit_test"
	const clients = Array.from({ length: 250 }, () => createDBClient(url))
	const pool = clients[0].$client
	try {
		assert.equal(new Set(clients.map(client => client.$client)).size, 1)
		const reloaded = await import("../dist/client.js?reload=1")
		assert.equal(reloaded.createDBClient(url).$client, pool)
	} finally {
		await pool.end()
	}
})

test("different databases are isolated and closed pools can be recreated", async () => {
	const first = createDBClient("postgresql://localhost/quanby_pool_test_a")
	const other = createDBClient("postgresql://localhost/quanby_pool_test_b")
	assert.notEqual(first.$client, other.$client)
	await first.$client.end()
	const replacement = createDBClient("postgresql://localhost/quanby_pool_test_a")
	try {
		assert.notEqual(first.$client, replacement.$client)
		assert.equal(replacement.$client.ended, false)
	} finally {
		await Promise.all([replacement.$client.end(), other.$client.end()])
	}
})
