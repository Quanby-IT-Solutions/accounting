import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const webRequire = createRequire(resolve(root, "apps/web/package.json"))
const { ORPCError, createORPCClient, isORPCErrorJson } = webRequire("@orpc/client")
const { OpenAPILink } = webRequire("@orpc/openapi-client/fetch")
const { oc } = webRequire("@orpc/contract")
const { z } = webRequire("zod")

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			...globals,
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const errors = load("apps/web/core/lib/api-error.ts")
const { decodeNestApiError } = load("apps/web/services/orpc/error-decoder.ts", {
	"@orpc/client": { ORPCError, isORPCErrorJson },
	"@/core/lib/api-error": errors,
})

function client(body, status, requests = []) {
	const { createOrpcLink } = load(
		"apps/web/services/orpc/client.ts",
		{
			"@orpc/client": { createORPCClient },
			"@orpc/openapi-client/fetch": { OpenAPILink },
			"@orpc/tanstack-query": { createTanstackQueryUtils: () => ({}) },
			"@repo/contracts": {
				v1Contract: {
					update: oc
						.route({ method: "PATCH", path: "/v1/records/{id}" })
						.input(z.object({ id: z.number(), name: z.string() }))
						.output(z.unknown()),
				},
			},
			"@/core/lib/utils": { getApiBaseUrl: () => "https://example.test/api" },
			"./error-decoder": { decodeNestApiError },
		},
		{
			window: {},
			Headers,
			fetch: async (url, options) => {
				const request = new Request(url, options)
				requests.push({
					url: request.url,
					method: request.method,
					credentials: request.credentials,
					body: await request.text(),
				})
				return new Response(JSON.stringify(body), {
					status,
					headers: { "content-type": "application/json", "set-cookie": "private-cookie" },
				})
			},
		}
	)
	return createORPCClient(createOrpcLink())
}

test("the real OpenAPI transport preserves a Nest edit rejection's status, code and validation details", async () => {
	const requests = []
	const api = client(
		{
			success: false,
			error: {
				code: "ConflictException",
				message: "This code already exists in your company.",
				details: { field: "code", conflictingRecordId: 42 },
			},
		},
		409,
		requests
	)
	await assert.rejects(api.update({ id: 42, name: "Updated" }), error => {
		assert.ok(error instanceof ORPCError)
		assert.equal(error.status, 409)
		assert.equal(error.code, "ConflictException")
		assert.equal(error.message, "This code already exists in your company.")
		assert.deepEqual(JSON.parse(JSON.stringify(error.data)), {
			details: { field: "code", conflictingRecordId: 42 },
		})
		return true
	})
	assert.equal(requests[0].url, "https://example.test/api/v1/records/42")
	assert.equal(requests[0].method, "PATCH")
	assert.equal(requests[0].credentials, "include")
	assert.deepEqual(JSON.parse(requests[0].body), { name: "Updated" })
})

test("authorization failures show the actual policy reason instead of a generic forbidden toast", async () => {
	const api = client(
		{
			success: false,
			error: {
				code: "ForbiddenException",
				message: "Workspace changed. Reload before continuing.",
			},
		},
		403
	)
	await assert.rejects(api.update({ id: 42, name: "Updated" }), error => {
		assert.equal(errors.getApiErrorMessage(error), "Workspace changed. Reload before continuing.")
		assert.equal(error.status, 403)
		assert.equal(error.data, undefined)
		return true
	})
})

test("the OpenAPI transport preserves the public database-setup reason for an invoice service failure", async () => {
	const message =
		"The database is missing required application setup. Contact an administrator to check its configuration."
	const api = client({ success: false, error: { code: "SERVICE_UNAVAILABLE", message } }, 503)
	await assert.rejects(api.update({ id: 42, name: "Updated" }), error => {
		assert.equal(error.status, 503)
		assert.equal(error.code, "SERVICE_UNAVAILABLE")
		assert.equal(errors.getApiErrorMessage(error), message)
		return true
	})
})

test("Nest message arrays are readable and the decoder omits transport metadata and credentials", () => {
	const error = decodeNestApiError(
		{
			success: false,
			error: {
				code: "BadRequestException",
				message: ["Name is required.", "Choose a valid status."],
				details: {
					field: "status",
					headers: { authorization: "secret" },
					url: "https://private.example.test/path",
					body: { privateRecord: "secret" },
					issues: [{ field: "name", password: "secret", token: "secret" }],
				},
			},
			headers: { cookie: "secret" },
			request: { body: { privateRecord: "secret" } },
		},
		{ status: 400 }
	)
	assert.equal(error.message, "Name is required.\nChoose a valid status.")
	assert.deepEqual(JSON.parse(JSON.stringify(error.data)), {
		details: { field: "status", issues: [{ field: "name" }] },
	})
	assert.ok(!JSON.stringify(error.toJSON()).includes("secret"))
	assert.ok(!JSON.stringify(error.toJSON()).includes("private.example"))
})

test("native oRPC errors retain their normal decoding and structured data", async () => {
	const native = new ORPCError("BAD_REQUEST", {
		status: 400,
		message: "Choose a valid status.",
		data: { field: "status" },
	})
	const api = client(native.toJSON(), 400)
	await assert.rejects(api.update({ id: 42, name: "Updated" }), error => {
		assert.equal(error.code, "BAD_REQUEST")
		assert.equal(error.message, native.message)
		assert.deepEqual(JSON.parse(JSON.stringify(error.data)), { field: "status" })
		return true
	})
})

test("all native oRPC modules show field validation reasons instead of a generic validation message", async () => {
	const native = new ORPCError("BAD_REQUEST", {
		status: 400,
		message: "Input validation failed",
		data: {
			issues: [
				{ path: ["lines", 0, "quantity"], message: "Enter a positive quantity.", input: "secret" },
				{ path: ["supplierId"], message: "Choose a supplier." },
			],
		},
	})
	const api = client(native.toJSON(), 400)
	await assert.rejects(api.update({ id: 42, name: "Updated" }), error => {
		assert.equal(
			error.message,
			"lines.0.quantity: Enter a positive quantity.\nsupplierId: Choose a supplier."
		)
		assert.ok(!JSON.stringify(error.data).includes("secret"))
		return true
	})
})

test("generic wrappers do not hide a deeper API reason and bare server errors use the caller's fallback", () => {
	assert.equal(
		errors.getApiErrorMessage({
			message: "Unknown error",
			data: { message: "The posting period is closed." },
		}),
		"The posting period is closed."
	)
	assert.equal(
		errors.getApiErrorMessage({ message: "Internal Server Error" }, "Unable to save this record."),
		"Unable to save this record."
	)
})

test("legacy generic OpenAPI errors reveal only the explicit nested message", () => {
	assert.equal(
		errors.getApiErrorMessage({
			message: "Unknown error",
			data: {
				url: "https://private.example.test/path",
				headers: { cookie: "secret" },
				body: { success: false, error: { message: "Record was changed by another user." } },
			},
		}),
		"Record was changed by another user."
	)
	assert.equal(
		errors.getApiErrorMessage({ data: { body: "<html>private content</html>" } }, "Save failed."),
		"Save failed."
	)
	assert.equal(
		errors.getApiErrorMessage(new Error("Connection unavailable.")),
		"Connection unavailable."
	)
})
