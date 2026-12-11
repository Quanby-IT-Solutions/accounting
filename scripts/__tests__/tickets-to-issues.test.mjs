import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const script = join(root, "scripts/tickets-to-issues.mjs")

// gh is never reachable here (empty PATH), so nothing can be created.
function dryRun(file) {
	return spawnSync(process.execPath, [script, file, "--project", "1", "--project-owner", "example", "--dry-run"], {
		encoding: "utf8",
		env: { PATH: "/nonexistent" },
	})
}

test("docs/TICKETS.md parses every ticket (41 from the package plus follow-ups) with every epic label", () => {
	const file = join(root, "docs/TICKETS.md")
	const titles = (readFileSync(file, "utf8").match(/^\*\*Title:\*\* \[/gm) ?? []).length
	assert.ok(titles >= 41, `expected at least 41 tickets, found ${titles}`)
	const result = dryRun(file)
	assert.equal(result.status, 0, result.stderr)
	assert.match(result.stdout, new RegExp(`Found ${titles} ticket\\(s\\)`))
	for (const label of ["template-sync", "ci-quality", "deps", "agent-rules", "auth-hardening", "api-hardening", "observability", "redis-optional", "e2e", "mobile"]) {
		assert.match(result.stdout, new RegExp(`^  ${label}$`, "m"), label)
	}
})

test("labels on the same line as the epic are kept (CI-5 parser fix)", () => {
	const dir = mkdtempSync(join(tmpdir(), "tickets-"))
	const file = join(dir, "TICKETS.md")
	writeFileSync(
		file,
		["**Title:** [A-1] First", "", "**Epic:** `alpha` · **Also touches:** `beta`, `gamma`", "", "Body", "", "---", "", "**Title:** [B-1] Second", "", "**Epic:** `delta`", ""].join("\n")
	)
	const result = dryRun(file)
	assert.equal(result.status, 0, result.stderr)
	assert.match(result.stdout, /Found 2 ticket\(s\)/)
	for (const label of ["ticket", "alpha", "beta", "gamma", "delta"]) assert.match(result.stdout, new RegExp(`^  ${label}$`, "m"), label)
})
