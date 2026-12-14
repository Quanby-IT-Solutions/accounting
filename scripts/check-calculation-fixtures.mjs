#!/usr/bin/env node
/**
 * FND-5 (AC3). The calculation fixture gate CI runs after regenerating the
 * fixtures from the real backend (`pnpm --filter @repo/backend
 * fixtures:calculation`):
 *
 *   node scripts/check-calculation-fixtures.mjs --base origin/electronic-invoicing --labels "a,b"
 *
 * 1. Drift: the regenerated files must equal the committed ones. A backend
 *    change that alters an expected value fails here until the new values are
 *    regenerated and committed.
 * 2. Approval: when a pull request changes any committed fixture compared
 *    with its base, it fails until a person adds the label
 *    `calculation-fixtures-approved`, after reviewing the value diff.
 */
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const FIXTURE_PATH = "packages/contracts/fixtures/calculation"
export const APPROVAL_LABEL = "calculation-fixtures-approved"

/**
 * The gate's decision from what git reports. Pure, so it is unit-tested.
 * @param {{ drift: string[], changedVsBase: string[], labels: string[], pullRequest: boolean }} state
 */
export function fixtureGate({ drift, changedVsBase, labels, pullRequest }) {
	const failures = []
	if (drift.length)
		failures.push(
			`The backend now produces different calculation fixtures (${drift.join(", ")}). ` +
				"Run `pnpm --filter @repo/backend fixtures:calculation`, review the value diff, and commit it."
		)
	if (pullRequest && changedVsBase.length && !labels.includes(APPROVAL_LABEL))
		failures.push(
			`This pull request changes calculation fixtures (${changedVsBase.join(", ")}). ` +
				`A person must review the new values and add the label \`${APPROVAL_LABEL}\`.`
		)
	return { ok: failures.length === 0, failures }
}

function git(args, cwd) {
	return execFileSync("git", args, { cwd, encoding: "utf8" })
		.split("\n")
		.map(line => line.trim())
		.filter(Boolean)
}

function argument(name) {
	const index = process.argv.indexOf(name)
	return index > 0 ? process.argv[index + 1] : undefined
}

function main() {
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
	const base = argument("--base")
	const labels = (argument("--labels") ?? "")
		.split(",")
		.map(label => label.trim())
		.filter(Boolean)
	// Modified, deleted or new files under the fixture folder, against HEAD.
	const drift = [
		...git(["diff", "--name-only", "HEAD", "--", FIXTURE_PATH], root),
		...git(["ls-files", "--others", "--exclude-standard", "--", FIXTURE_PATH], root),
	]
	const changedVsBase = base
		? git(["diff", "--name-only", `${base}...HEAD`, "--", FIXTURE_PATH], root)
		: []
	const result = fixtureGate({ drift, changedVsBase, labels, pullRequest: Boolean(base) })
	if (drift.length)
		console.log(
			execFileSync("git", ["diff", "--stat", "HEAD", "--", FIXTURE_PATH], {
				cwd: root,
				encoding: "utf8",
			})
		)
	for (const failure of result.failures) console.error(`::error::${failure}`)
	if (result.ok)
		console.log(
			"Calculation fixtures: up to date" +
				(changedVsBase.length ? `, changes approved (${APPROVAL_LABEL})` : "")
		)
	process.exit(result.ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
