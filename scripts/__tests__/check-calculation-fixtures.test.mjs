// FND-5 (AC3). A backend change that alters an expected calculation value
// fails CI until the regenerated values are committed and a person approves
// them on the pull request.
import assert from "node:assert/strict"
import test from "node:test"

import { APPROVAL_LABEL, fixtureGate } from "../check-calculation-fixtures.mjs"

const clean = { drift: [], changedVsBase: [], labels: [], pullRequest: true }

test("unchanged fixtures pass", () => {
	assert.deepEqual(fixtureGate(clean), { ok: true, failures: [] })
})

test("a backend change that alters a value fails until the fixtures are regenerated", () => {
	const result = fixtureGate({
		...clean,
		drift: ["packages/contracts/fixtures/calculation/cwt.json"],
	})
	assert.equal(result.ok, false)
	assert.match(result.failures[0], /fixtures:calculation/)
	// Even an approved pull request cannot skip regeneration.
	assert.equal(fixtureGate({ ...clean, drift: ["x.json"], labels: [APPROVAL_LABEL] }).ok, false)
})

test("committed new values fail until a person adds the approval label", () => {
	const changed = { ...clean, changedVsBase: ["packages/contracts/fixtures/calculation/cwt.json"] }
	const waiting = fixtureGate(changed)
	assert.equal(waiting.ok, false)
	assert.match(waiting.failures[0], new RegExp(APPROVAL_LABEL))
	assert.equal(fixtureGate({ ...changed, labels: ["other"] }).ok, false)
	assert.equal(fixtureGate({ ...changed, labels: ["other", APPROVAL_LABEL] }).ok, true)
})

test("a push (no pull request) checks drift only", () => {
	assert.equal(fixtureGate({ ...clean, pullRequest: false, changedVsBase: ["a.json"] }).ok, true)
	assert.equal(fixtureGate({ ...clean, pullRequest: false, drift: ["a.json"] }).ok, false)
})
