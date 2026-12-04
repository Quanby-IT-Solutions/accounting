import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")

test("offline synchronization does not invent a numbered adjustment for a provisional invoice draft", () => {
	const source = readFileSync(
		resolve(root, "apps/web/features/offline/lib/offline-shell.ts"),
		"utf8"
	)
	assert.doesNotMatch(source, /Offline sync adjustment/)
})
