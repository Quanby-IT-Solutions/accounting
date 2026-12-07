import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { diagnoseOrigin, diagnoseOriginList, formatOriginDiagnostic, parseOriginList, warnAboutOriginLists } from "../dist/origin-list.js"

const PRODUCTION = ["https://qcas.quanbyit.com", "https://einvoice.quanby.example", "http://localhost:3001", "http://192.168.1.25:3001", "http://[::1]:3001"]

test("well-formed origins, including production values, produce no warning", () => {
	for (const origin of PRODUCTION) assert.equal(diagnoseOrigin(origin), null, origin)
	const warnings = []
	warnAboutOriginLists({ CORS_ORIGINS: PRODUCTION.join(", "), BETTER_AUTH_TRUSTED_ORIGINS: PRODUCTION.join(",") }, w => warnings.push(w))
	assert.deepEqual(warnings, [])
	warnAboutOriginLists({}, w => warnings.push(w))
	assert.deepEqual(warnings, [], "unset lists log nothing")
})

test("entries that can never match are named with the corrected origin", () => {
	const cases = [
		["https://qcas.quanbyit.com/", /trailing slash/, "https://qcas.quanbyit.com"],
		["https://qcas.quanbyit.com/api", /path \(\/api\)/, "https://qcas.quanbyit.com"],
		["https://qcas.quanbyit.com?x=1", /query/, "https://qcas.quanbyit.com"],
		["qcas.quanbyit.com", /no scheme/, "https://qcas.quanbyit.com"],
		["https://qcas.quanbyit.com/#a", /fragment/, "https://qcas.quanbyit.com"],
	]
	for (const [entry, problem, suggestion] of cases) {
		const [d] = diagnoseOriginList("CORS_ORIGINS", entry)
		assert.match(d.problem, problem, entry)
		assert.equal(d.suggestion, suggestion, entry)
		assert.match(formatOriginDiagnostic(d), /still used exactly as written/)
	}
	const warnings = []
	warnAboutOriginLists({ CORS_ORIGINS: "https://a.test/, https://b.test", BETTER_AUTH_TRUSTED_ORIGINS: "c.test" }, w => warnings.push(w))
	assert.equal(warnings.length, 2, "one warning per malformed entry")
})

test("credentials in an entry are never logged", () => {
	const [d] = diagnoseOriginList("CORS_ORIGINS", "https://user:hunter2@a.test/")
	assert.ok(!formatOriginDiagnostic(d).includes("hunter2"))
})

test("never throws, whatever the input", () => {
	for (const raw of [undefined, "", ",,,", "::::", "%%%", "javascript:alert(1)", "*", " , http://a.test ,"]) {
		assert.doesNotThrow(() => diagnoseOriginList("X", raw))
	}
})

test("splitting matches today's code exactly, so accepted and rejected origins are unchanged", () => {
	// The three existing consumers, as written in app.config.ts and config.ts.
	const originCheck = (raw, origin) => raw.split(",").map(v => v.trim()).includes(origin)
	const cors = raw => raw.split(",").map(o => o.trim())
	const trusted = raw => raw?.split(",").map(o => o.trim()).filter(Boolean) ?? []
	const table = ["https://a.test, https://b.test/", " http://localhost:3001 ,", "a.test,https://a.test/api", ",,https://c.test"]
	const probes = ["https://a.test", "https://b.test", "https://b.test/", "http://localhost:3001", "a.test", "", "https://c.test"]
	for (const raw of table) {
		assert.deepEqual(parseOriginList(raw), trusted(raw), raw)
		for (const origin of probes) {
			const before = originCheck(raw, origin)
			diagnoseOriginList("CORS_ORIGINS", raw)
			assert.equal(originCheck(raw, origin), before)
			assert.equal(cors(raw).includes(origin), before, `${raw} / ${origin}`)
		}
	}
	// The diagnostic is wired in without touching the matching code.
	const appConfig = readFileSync(new URL("../../../apps/backend/src/config/app.config.ts", import.meta.url), "utf8")
	assert.match(appConfig, /!env\.CORS_ORIGINS\.split\(","\)/)
	const authConfig = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8")
	assert.match(authConfig, /authEnv\.BETTER_AUTH_TRUSTED_ORIGINS\?\.split\(","\)/)
	assert.doesNotMatch(authConfig, /origin-list/)
})
