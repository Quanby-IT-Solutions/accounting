import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"

const toolsRequire = createRequire(new URL("../../tooling/eslint/package.json", import.meta.url))
const nextRequire = createRequire(toolsRequire.resolve("@next/eslint-plugin-next"))
const globRequire = createRequire(nextRequire.resolve("fast-glob"))
const micromatchRequire = createRequire(globRequire.resolve("micromatch"))
const braces = micromatchRequire("braces")

test("installed tooling parser rejects deep curly and parenthesis recursion safely", () => {
	for (const method of ["parse", "compile", "expand", "stringify"]) {
		for (const [open, close] of [
			["{", "}"],
			["(", ")"],
		]) {
			const pattern = open.repeat(512) + "a,b" + close.repeat(512)
			assert.throws(
				() => braces[method](pattern),
				error => error instanceof SyntaxError && /safe limit/.test(error.message)
			)
		}
	}
})
test("ordinary tooling brace globs remain usable", () => {
	assert.deepEqual(braces.expand("src/{a,b}/**/*.{ts,tsx}"), [
		"src/a/**/*.ts",
		"src/a/**/*.tsx",
		"src/b/**/*.ts",
		"src/b/**/*.tsx",
	])
	assert.deepEqual(braces.expand("\\{literal\\}"), ["{literal}"])
})
