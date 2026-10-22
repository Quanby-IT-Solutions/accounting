import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const root = new URL("../../../", import.meta.url)
test("Docker excludes every nested environment file without re-inclusions", () => {
	const text = readFileSync(new URL(".dockerignore", root), "utf8")
	const patterns = text
		.split(/\r?\n/)
		.map(v => v.trim())
		.filter(v => v && !v.startsWith("#"))
	assert.ok(patterns.includes("**/.env"))
	assert.ok(patterns.includes("**/.env.*"))
	assert.equal(
		patterns.some(v => v.startsWith("!") && v.includes(".env")),
		false
	)
})
test("prepared ownership schema is gated, additive and not auto-registered", () => {
	const migration = readFileSync(
		new URL("packages/db/security/20261022-ownership.prepare.sql", root),
		"utf8"
	)
	const code = migration.replace(/--[^\n]*/g, "")
	assert.match(code, /current_setting\('app.approve_security_schema'/)
	assert.doesNotMatch(code, /(?:^|;)\s*(?:DROP|DELETE|TRUNCATE|UPDATE|INSERT)\b/im)
	assert.match(code, /FOREIGN KEY \(chart_account_id, company_id\)/)
	const runner = readFileSync(new URL("packages/db/src/apply-custom-migrations.ts", root), "utf8")
	assert.equal(runner.includes("20261022-ownership"), false)
})
