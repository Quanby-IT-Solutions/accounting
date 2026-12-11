import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
	changedFiles,
	checkCommand,
	globToRegExp,
	PACKAGE_DIRS,
	scriptScope,
	selectFiles,
} from "../changed-files.mjs"

// CI-7: lint and format only the files a branch changed, with the scope each
// package's own script already uses.
const packages = [
	{
		dir: "apps/backend",
		name: "@repo/backend",
		scripts: { lint: 'eslint "src/**/*.ts"', format: 'prettier --check "src/**/*.ts"' },
	},
	{
		dir: "apps/web",
		name: "@repo/web",
		scripts: { lint: "eslint", format: "prettier --check . --ignore-path ../../.gitignore" },
	},
	{ dir: "packages/e2e-web", name: "@repo/e2e-web", scripts: { test: "playwright test" } },
]

test("globs match the way package scripts mean them", () => {
	const pattern = globToRegExp("src/**/*.ts")
	assert.ok(pattern.test("src/main.ts"))
	assert.ok(pattern.test("src/a/b/c.ts"))
	assert.ok(!pattern.test("test/main.ts"))
	assert.ok(!pattern.test("src/main.tsx"))
	assert.ok(!pattern.test("src/main.ts.bak"))
	assert.equal(scriptScope("eslint"), null)
	assert.equal(scriptScope(undefined), undefined)
})

test("each file goes to its package, within that package's script scope", () => {
	const changed = [
		"apps/backend/src/app.module.ts",
		"apps/backend/test/app.e2e-spec.ts",
		"apps/backend/package.json",
		"apps/web/features/users/api/users.hooks.ts",
		"apps/web/README.md",
		"packages/e2e-web/tests/x.spec.ts",
		"docs/PRD.md",
	]
	assert.deepEqual(selectFiles(changed, "lint", packages), [
		{ dir: "apps/backend", name: "@repo/backend", files: ["src/app.module.ts"] },
		{ dir: "apps/web", name: "@repo/web", files: ["features/users/api/users.hooks.ts"] },
	])
	assert.deepEqual(selectFiles(changed, "format", packages), [
		{ dir: "apps/backend", name: "@repo/backend", files: ["src/app.module.ts"] },
		{
			dir: "apps/web",
			name: "@repo/web",
			files: ["features/users/api/users.hooks.ts", "README.md"],
		},
	])
})

test("a branch with no checkable change has nothing to run", () => {
	assert.deepEqual(selectFiles(["docs/PRD.md", "apps/mobile/lib/main.dart"], "lint", packages), [])
	assert.deepEqual(selectFiles([], "format", packages), [])
})

test("a folder that only shares a prefix is not the package", () => {
	assert.deepEqual(selectFiles(["apps/web-legacy/a.ts"], "lint", packages), [])
})

test("changed files are added or modified since the merge base, deletions excluded", () => {
	const calls = []
	const files = changedFiles("origin/electronic-invoicing", (cmd, args) => {
		calls.push([cmd, ...args])
		return args[0] === "merge-base" ? "abc123\n" : "a.ts\0dir/b file.ts\0"
	})
	assert.deepEqual(files, ["a.ts", "dir/b file.ts"])
	assert.deepEqual(calls[0], ["git", "merge-base", "origin/electronic-invoicing", "HEAD"])
	assert.deepEqual(calls[1], [
		"git",
		"diff",
		"--name-only",
		"--diff-filter=AM",
		"-z",
		"abc123",
		"HEAD",
	])
})

test("the check commands only check, never fix", () => {
	const lint = checkCommand("lint", ["src/a.ts"])
	const format = checkCommand("format", ["src/a.ts"])
	assert.ok(!lint.includes("--fix"))
	assert.ok(format.includes("--check") && !format.includes("--write"))
	assert.equal(lint.at(-1), "src/a.ts")
	assert.equal(lint.at(-2), "--")
})

test("every listed package exists and the real scripts are understood", () => {
	for (const dir of PACKAGE_DIRS) {
		const manifest = JSON.parse(
			readFileSync(new URL(`../../${dir}/package.json`, import.meta.url), "utf8")
		)
		for (const kind of ["lint", "format"]) {
			if (manifest.scripts?.[kind])
				assert.notEqual(scriptScope(manifest.scripts[kind]), undefined, `${dir} ${kind}`)
		}
	}
	const backend = JSON.parse(
		readFileSync(new URL("../../apps/backend/package.json", import.meta.url), "utf8")
	)
	assert.deepEqual(
		selectFiles(["apps/backend/src/main.ts", "apps/backend/scripts/x.ts"], "lint", [
			{ dir: "apps/backend", name: backend.name, scripts: backend.scripts },
		])[0].files,
		["src/main.ts"]
	)
})

test("CI runs both changed-file jobs without a database or secrets", () => {
	const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8")
	assert.match(workflow, /name: Lint \(changed\)/)
	assert.match(workflow, /name: Format \(changed\)/)
	assert.match(workflow, /node scripts\/changed-files\.mjs lint/)
	assert.match(workflow, /node scripts\/changed-files\.mjs format/)
	assert.doesNotMatch(workflow, /secrets\./)
})
