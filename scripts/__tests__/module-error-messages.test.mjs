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
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
				return imports[name]
			},
			...globals,
		}
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")

function notifications() {
	const calls = []
	const toast = {
		loading: message => {
			calls.push(["loading", message])
			return "pending-toast"
		},
		error: (message, options) => calls.push(["error", message, options]),
	}
	const api = load(
		"apps/web/services/tanstack-query/mutation-toast.ts",
		{
			"sonner": { toast },
			"@/core/lib/api-error": errors,
		},
		{ window: {} }
	)
	return { api, calls }
}

test("module mutation toasts show the API rejection even when a generic module error is configured", () => {
	const { api, calls } = notifications()
	const mutation = {
		options: {
			mutationKey: ["invoices", "create"],
			meta: { toast: { error: "Unable to save invoice." } },
		},
	}
	api.notifyMutationPending(mutation)
	api.notifyMutationError(mutation, { error: { message: "The posting period is closed." } })
	assert.equal(calls[1][1], "The posting period is closed.")
	assert.equal(calls[1][2].id, "pending-toast")
})

test("a module's error text remains its fallback when no actual reason is available", () => {
	const { api, calls } = notifications()
	const mutation = { options: { meta: { toast: { error: "Unable to save invoice." } } } }
	api.notifyMutationError(mutation, { message: "Internal Server Error" })
	assert.equal(calls[0][1], "Unable to save invoice.")
})

test("silent mutations keep their inline error handling without adding duplicate notifications", () => {
	const { api, calls } = notifications()
	api.notifyMutationError(
		{ options: { meta: { toast: { silent: true } } } },
		new Error("Review the highlighted fields.")
	)
	assert.equal(calls.length, 0)
})

test("shared messages expose validation reasons but never raw response bodies or input values", () => {
	assert.equal(
		errors.getApiErrorMessage({
			message: "Input validation failed",
			data: {
				issues: [
					{ path: ["amount"], message: "Enter an amount greater than zero.", input: "secret" },
				],
			},
		}),
		"amount: Enter an amount greater than zero."
	)
	assert.equal(
		errors.getApiErrorMessage(
			{ data: { body: "<html>private proxy response</html>" } },
			"Try again."
		),
		"Try again."
	)
})
