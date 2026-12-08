import assert from "node:assert/strict"
import test from "node:test"

import { EPICS, previousTag, prNumbers, renderNotes } from "../release-notes.mjs"

test("the previous tag is the highest v1 tag below the release, by version not by name", () => {
	const tags = ["v1.0.0", "v1.2.0", "v1.10.0", "v1.9.3", "v2.0.0", "v1.10.1"]
	assert.equal(previousTag("v1.10.1", tags), "v1.10.0")
	assert.equal(previousTag("v1.10.0", tags), "v1.9.3")
	assert.equal(previousTag("v1.0.0", tags), null)
	assert.throws(() => previousTag("1.0.0", tags))
})

test("PR numbers come from squash and merge subjects", () => {
	assert.deepEqual(
		prNumbers([
			"[RED-1] Share counters (#41)",
			"Merge pull request #12 from x/y",
			"fix typo",
			"[OBS-3] Sentry (#41)",
		]),
		[12, 41]
	)
})

test("notes are grouped by epic label in epic order, unlabeled last", () => {
	const notes = renderNotes("v1.1.0", "v1.0.0", [
		{ number: 3, title: "[OBS-3] Add Sentry", labels: ["observability", "ticket"] },
		{ number: 1, title: "[SYNC-1] Baseline", labels: ["template-sync"] },
		{ number: 2, title: "Docs fix\nsecond line", labels: [] },
	])
	assert.ok(notes.indexOf("### template-sync") < notes.indexOf("### observability"))
	assert.ok(notes.indexOf("### observability") < notes.indexOf("### Other"))
	assert.match(notes, /- Docs fix second line \(#2\)/)
	assert.match(notes, /Changes since v1\.0\.0\./)
	assert.equal(EPICS.length, 10)
})
