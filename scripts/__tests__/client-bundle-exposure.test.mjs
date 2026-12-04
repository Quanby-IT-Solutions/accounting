import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"

import { checkClientBundle } from "../check-client-bundle.mjs"

test("production scanner rejects disclosed data in chunks and source maps", async t => {
	const directory = await mkdtemp(resolve(tmpdir(), "quanby-client-bundle-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	await mkdir(resolve(directory, "static/chunks"), { recursive: true })
	await writeFile(resolve(directory, "static/chunks/app.js"), "const title = 'Payroll';")
	assert.deepEqual((await checkClientBundle(directory)).violations, [])
	await writeFile(
		resolve(directory, "static/chunks/fixture.js"),
		"const email='admin@quanby.com'; const schema='grossPayroll';"
	)
	await writeFile(
		resolve(directory, "static/chunks/fixture.js.map"),
		'{"sourcesContent":["192.168.1.25"]}'
	)
	const result = await checkClientBundle(directory)
	assert.equal(result.filesChecked, 3)
	assert.deepEqual(result.violations.map(item => item.marker).sort(), [
		"192.168.1.25",
		"admin@quanby.com",
		"grossPayroll",
	])
})

test("production scanner fails closed when no compiled browser output exists", async t => {
	const directory = await mkdtemp(resolve(tmpdir(), "quanby-client-empty-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	await assert.rejects(checkClientBundle(directory))
	await mkdir(resolve(directory, "static"))
	await assert.rejects(checkClientBundle(directory), /No browser JavaScript/)
})
