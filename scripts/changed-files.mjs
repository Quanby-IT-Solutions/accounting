#!/usr/bin/env node
// Lint or format-check only the files a branch changed (CI-7).
//   node scripts/changed-files.mjs lint|format [--base <ref>] [--list]
// Files are those added or modified since the merge base with --base
// (default origin/electronic-invoicing). Each file goes to the workspace
// package that owns it, and only if that package's own `lint` or `format`
// script would check it, so the result matches the full-repo jobs restricted
// to the changed files. ESLint and Prettier run inside each package, so its
// config applies. A branch that changes no checkable file passes.
// Never reads .env files and never connects to a database. No bulk fix (D19).
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** Workspace folders that can own lint or format scripts. */
export const PACKAGE_DIRS = [
	"apps/backend",
	"apps/web",
	"packages/auth",
	"packages/contracts",
	"packages/db",
	"packages/observability",
	"tooling/eslint",
	"tooling/prettier",
]

const LINT_EXTENSIONS = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/

/** A glob such as `src/**\/*.ts` as a regular expression on package-relative paths. */
export function globToRegExp(glob) {
	let pattern = ""
	for (let index = 0; index < glob.length; index++) {
		const char = glob[index]
		if (char === "*" && glob[index + 1] === "*") {
			pattern += glob[index + 2] === "/" ? "(?:.*/)?" : ".*"
			index += glob[index + 2] === "/" ? 2 : 1
		} else if (char === "*") pattern += "[^/]*"
		else pattern += char.replace(/[.+?^${}()|[\]\\]/g, "\\$&")
	}
	return new RegExp(`^${pattern}$`)
}

/**
 * What a package script checks: the quoted globs it passes, or `null` when it
 * passes `.` or nothing (the tool's own config and ignore files decide).
 */
export function scriptScope(script) {
	if (!script) return undefined
	const globs = [...script.matchAll(/"([^"]+)"/g)].map(match => match[1])
	return globs.length ? globs.map(globToRegExp) : null
}

/**
 * Groups changed files by owning package for `kind` ("lint" or "format").
 * `packages` is [{ dir, name, scripts }]. Returns [{ dir, name, files }] with
 * package-relative paths, omitting packages with nothing to check.
 */
export function selectFiles(changed, kind, packages) {
	const groups = []
	for (const pkg of packages) {
		const scope = scriptScope(pkg.scripts?.[kind])
		if (scope === undefined) continue
		const files = changed
			.filter(file => file.startsWith(`${pkg.dir}/`))
			.map(file => file.slice(pkg.dir.length + 1))
			.filter(file =>
				scope === null
					? kind === "format" || LINT_EXTENSIONS.test(file)
					: scope.some(pattern => pattern.test(file))
			)
		if (files.length) groups.push({ dir: pkg.dir, name: pkg.name, files })
	}
	return groups
}

/** Added or modified files since the merge base with `base`. */
export function changedFiles(
	base,
	run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" })
) {
	const mergeBase = run("git", ["merge-base", base, "HEAD"]).trim()
	return run("git", ["diff", "--name-only", "--diff-filter=AM", "-z", mergeBase, "HEAD"])
		.split("\0")
		.filter(Boolean)
}

/** The command that checks `files` inside one package. */
export function checkCommand(kind, files) {
	return kind === "lint"
		? [
				"exec",
				"eslint",
				"--flag",
				"unstable_native_nodejs_ts_config",
				"--no-warn-ignored",
				"--",
				...files,
			]
		: [
				"exec",
				"prettier",
				"--check",
				"--ignore-unknown",
				"--ignore-path",
				"../../.gitignore",
				"--",
				...files,
			]
}

function main() {
	const args = process.argv.slice(2)
	const kind = args[0]
	if (kind !== "lint" && kind !== "format") {
		console.error("usage: node scripts/changed-files.mjs lint|format [--base <ref>] [--list]")
		process.exit(2)
	}
	const baseIndex = args.indexOf("--base")
	const base = baseIndex === -1 ? "origin/electronic-invoicing" : args[baseIndex + 1]
	const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
	process.chdir(root)

	const packages = PACKAGE_DIRS.filter(dir => existsSync(join(dir, "package.json"))).map(dir => {
		const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
		return { dir, name: manifest.name, scripts: manifest.scripts ?? {} }
	})
	const groups = selectFiles(changedFiles(base), kind, packages)
	if (!groups.length) {
		console.log(`No changed files to ${kind} since ${base}.`)
		return
	}
	let failed = 0
	for (const group of groups) {
		console.log(`::group::${kind} ${group.name} (${group.files.length} file(s))`)
		for (const file of group.files) console.log(`  ${relative(root, join(group.dir, file))}`)
		if (!args.includes("--list")) {
			const result = spawnSync(
				"pnpm",
				["--filter", group.name, ...checkCommand(kind, group.files)],
				{
					stdio: "inherit",
				}
			)
			if (result.status !== 0) failed++
		}
		console.log("::endgroup::")
	}
	if (failed) {
		console.error(
			`${kind} failed in ${failed} package(s). Fix the files listed above; nothing else is checked.`
		)
		process.exit(1)
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
