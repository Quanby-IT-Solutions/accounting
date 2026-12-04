import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			Error,
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected shared request import: ${name}`)
				return imports[name]
			},
			...globals,
		}
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")

test("shared API errors preserve nested authorization and validation messages", () => {
	assert.equal(
		errors.getApiErrorMessage({
			error: { code: "UnauthorizedException", message: "This account is unavailable" },
		}),
		"This account is unavailable"
	)
	assert.equal(
		errors.getApiErrorMessage({
			error: { message: ["Name is required.", "Choose a valid status."] },
		}),
		"Name is required.\nChoose a valid status."
	)
})

test("shared API errors use the provided fallback for non-JSON proxy failures", () => {
	assert.equal(
		errors.getApiErrorMessage("<html>private proxy response</html>", "Request failed (502)"),
		"Request failed (502)"
	)
})
