import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = process.cwd()
const require = createRequire(resolve(root, "apps/web/package.json"))
const ts = require("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "apps/web/features/bir-compliance/lib/2551q-period.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports }
)
const { create2551QPeriod, latestCompleted2551QPeriod, parse2551QYear, isSame2551QPeriod } =
	module.exports
const now = new Date("2026-11-06T03:00:00Z")

test("selects the latest completed quarter instead of an unfinished quarter", () => {
	const period = latestCompleted2551QPeriod(now)
	assert.equal(period.key, "2026-Q3")
	assert.equal(period.periodStart, "2026-07-01")
	assert.equal(period.periodEnd, "2026-09-30")
	assert.equal(period.isInProgress, false)
	assert.equal(period.isFuture, false)
})

test("uses the Manila quarter at a UTC year and quarter boundary", () => {
	assert.equal(latestCompleted2551QPeriod(new Date("2025-12-31T16:00:00Z")).key, "2025-Q4")
	assert.equal(latestCompleted2551QPeriod(new Date("2026-03-31T16:00:00Z")).key, "2026-Q1")
	assert.equal(latestCompleted2551QPeriod(new Date("2026-03-31T15:59:59Z")).key, "2025-Q4")
})

test("allows historical quarters beyond the old eight-quarter list", () => {
	const period = create2551QPeriod(2019, 1, now)
	assert.equal(period.label, "2019 · Q1")
	assert.equal(period.periodStart, "2019-01-01")
	assert.equal(period.periodEnd, "2019-03-31")
})

test("keeps exact quarter dates across leap years and December", () => {
	assert.equal(create2551QPeriod(2024, 1, now).periodEnd, "2024-03-31")
	assert.equal(create2551QPeriod(2024, 2, now).periodStart, "2024-04-01")
	assert.equal(create2551QPeriod(2026, 4, now).periodEnd, "2026-12-31")
	assert.equal(create2551QPeriod(9999, 4, now).periodEnd, "9999-12-31")
})

test("distinguishes the current quarter and future quarters", () => {
	assert.equal(create2551QPeriod(2026, 4, now).isInProgress, true)
	assert.equal(create2551QPeriod(2026, 4, now).isFuture, false)
	assert.equal(create2551QPeriod(2027, 1, now).isFuture, true)
	assert.equal(create2551QPeriod(2027, 1, now).isInProgress, false)
})

test("rejects incomplete or invalid years rather than silently changing the period", () => {
	for (const input of ["", "26", "202", "1899", "10000", "2026.5", "2e3", "-2026"])
		assert.equal(parse2551QYear(input), null, input)
	assert.equal(parse2551QYear(" 2026 "), 2026)
	assert.equal(parse2551QYear("1900"), 1900)
	assert.equal(parse2551QYear("9999"), 9999)
	for (const year of [1899, 10000, NaN, Infinity, 2026.5])
		assert.throws(() => create2551QPeriod(year, 1, now), /return year/)
	for (const quarter of [0, 5, NaN, 1.5])
		assert.throws(() => create2551QPeriod(2026, quarter, now), /return quarter/)
})

test("filters saved returns by the whole selected period including its year", () => {
	const period = create2551QPeriod(2026, 3, now)
	assert.equal(isSame2551QPeriod("2026-07-01", "2026-09-30", period), true)
	assert.equal(
		isSame2551QPeriod("2026-07-01T00:00:00.000Z", "2026-09-30T23:59:59.999Z", period),
		true
	)
	assert.equal(isSame2551QPeriod("2025-07-01", "2025-09-30", period), false)
	assert.equal(isSame2551QPeriod("2026-07-02", "2026-09-30", period), false)
	assert.equal(isSame2551QPeriod(null, undefined, period), false)
})
