import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { after, before, test } from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const backendRequire = createRequire(resolve(root, "apps/backend/package.json"))
const ts = backendRequire("typescript")
backendRequire("reflect-metadata")
const nest = backendRequire("@nestjs/common")
const { Test } = backendRequire("@nestjs/testing")
const request = backendRequire("supertest")
const orpcNest = backendRequire("@orpc/nest")
const orpc = backendRequire("@orpc/server")
const { oc } = backendRequire("@orpc/contract")
const { z } = backendRequire("zod")

function load(path, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Reflect,
			Error,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected error-boundary import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const descriptions = load("apps/backend/src/common/security/api-error.ts", {
	"@nestjs/common": nest,
})
const details = load("apps/backend/src/common/security/http-error-details.ts", {
	"@nestjs/common": nest,
})
const errors = load("apps/backend/src/common/security/orpc-http-error.ts", {
	"@nestjs/common": nest,
	"@orpc/server": orpc,
	"./api-error": descriptions,
	"./http-error-details": details,
})
const { ORPCCommonModule } = load("apps/backend/src/common/orpc/orpc.module.ts", {
	"@nestjs/common": nest,
	"@orpc/nest": orpcNest,
	"@orpc/zod/zod4": backendRequire("@orpc/zod/zod4"),
	"@/common/security/orpc-http-error": errors,
	// mobile-app (INV-6): the module also registers the idempotent-response capture.
	"@/common/interceptors/orpc-idempotent-response": {
		captureIdempotentResponse: options => options.next(),
	},
})
const { HttpExceptionFilter } = load("apps/backend/src/common/filters/http-exception.filter.ts", {
	"@nestjs/common": nest,
	"nestjs-zod": backendRequire("nestjs-zod"),
	"zod": { z: z, ZodError: z.ZodError },
	"@/common/security/api-error": descriptions,
	"@/common/security/http-error-details": details,
})

const modules = ["purchases", "sales", "payments", "suppliers", "inventory", "journals", "reports"]
const privateDiagnostic = "insert into users values ('private-password', 'private-token')"
const nativeError = new orpc.ORPCError("CONFLICT", {
	status: 409,
	message: "This record was changed. Reload it before saving.",
	data: { field: "version" },
})

class ModuleController {}
nest.Controller()(ModuleController)
for (const name of modules) {
	const contract = oc
		.route({ method: "POST", path: `/${name}/records`, successStatus: 201 })
		.input(z.object({ name: z.string().min(1, "Name is required."), scenario: z.string() }))
		.output(z.object({ saved: z.boolean() }))
	Object.defineProperty(ModuleController.prototype, name, {
		value() {
			// These handlers intentionally have no per-controller error wrapper:
			// the real shared Nest/oRPC module must handle every module's failures.
			return orpc.implement(contract).handler(({ input }) => {
				switch (input.scenario) {
					case "validation":
						throw new nest.BadRequestException(["Choose a supplier.", "Enter an invoice date."])
					case "forbidden":
						throw new nest.ForbiddenException("You cannot change records in this workspace.")
					case "missing":
						throw new nest.NotFoundException("The requested record no longer exists.")
					case "database":
						throw new Error(privateDiagnostic, {
							cause: { code: "23505", detail: privateDiagnostic },
						})
					case "setup":
						throw new Error(privateDiagnostic, { cause: { code: "42703" } })
					case "service":
						throw new nest.ServiceUnavailableException(
							"The file service is unavailable. Retry shortly."
						)
					case "details":
						throw new nest.ConflictException({
							message: "Complete the required setup.",
							missing: ["supplier"],
						})
					case "native":
						throw nativeError
					case "unexpected":
						throw new Error(privateDiagnostic)
					default:
						return { saved: true }
				}
			})
		},
	})
	orpcNest.Implement(contract)(
		ModuleController.prototype,
		name,
		Object.getOwnPropertyDescriptor(ModuleController.prototype, name)
	)
}

class RestController {
	validation() {
		throw new nest.BadRequestException(["Name is required.", "Choose a valid date."])
	}
	database() {
		throw new Error(privateDiagnostic, { cause: { code: "23505", detail: privateDiagnostic } })
	}
	unexpected() {
		throw new Error(privateDiagnostic)
	}
}
nest.Controller("rest")(RestController)
for (const method of ["validation", "database", "unexpected"]) {
	nest.Post(method)(
		RestController.prototype,
		method,
		Object.getOwnPropertyDescriptor(RestController.prototype, method)
	)
}

let app
before(async () => {
	nest.Logger.overrideLogger(false)
	const testing = await Test.createTestingModule({
		imports: [ORPCCommonModule],
		controllers: [ModuleController, RestController],
		providers: [
			{ provide: backendRequire("@nestjs/core").APP_FILTER, useClass: HttpExceptionFilter },
		],
	}).compile()
	app = testing.createNestApplication({ logger: false })
	await app.init()
})
after(async () => app?.close())

for (const name of modules) {
	test(`${name}: the global boundary preserves the service validation reason`, async () => {
		const response = await request(app.getHttpServer())
			.post(`/${name}/records`)
			.send({ name: "Record", scenario: "validation" })
			.expect(400)
		assert.equal(response.body.code, "BAD_REQUEST")
		assert.equal(response.body.message, "Choose a supplier.\nEnter an invoice date.")
	})
}

for (const [scenario, status, code, message] of [
	["forbidden", 403, "FORBIDDEN", /cannot change records/],
	["missing", 404, "NOT_FOUND", /no longer exists/],
	["database", 409, "CONFLICT", /already exists/i],
	["setup", 503, "SERVICE_UNAVAILABLE", /database.*(setup|schema)|setup.*database/i],
	["service", 503, "SERVICE_UNAVAILABLE", /file service is unavailable/],
	["unexpected", 500, "INTERNAL_SERVER_ERROR", /retry or contact support/i],
]) {
	test(`the real HTTP transport preserves ${scenario} status and safe explanation`, async () => {
		const response = await request(app.getHttpServer())
			.post("/payments/records")
			.send({ name: "Record", scenario })
			.expect(status)
		assert.equal(response.body.code, code)
		assert.match(response.body.message, message)
		assert.doesNotMatch(
			JSON.stringify(response.body),
			/private-password|private-token|insert into|stack|cause/
		)
	})
}

test("native oRPC errors retain their declared status and structured data", async () => {
	const response = await request(app.getHttpServer())
		.post("/sales/records")
		.send({ name: "Record", scenario: "native" })
		.expect(409)
	assert.equal(response.body.message, nativeError.message)
	assert.deepEqual(response.body.data, nativeError.data)
})

test("deliberate validation details survive the global transport", async () => {
	const response = await request(app.getHttpServer())
		.post("/reports/records")
		.send({ name: "Record", scenario: "details" })
		.expect(409)
	assert.equal(response.body.message, "Complete the required setup.")
	assert.deepEqual(response.body.data, { details: { missing: ["supplier"] } })
})

test("contract input validation retains its actual field issues", async () => {
	const response = await request(app.getHttpServer())
		.post("/suppliers/records")
		.send({ name: "", scenario: "success" })
		.expect(400)
	assert.equal(response.body.data.issues[0].message, "Name is required.")
})

test("successful requests still return their original output", async () => {
	const response = await request(app.getHttpServer())
		.post("/inventory/records")
		.send({ name: "Record", scenario: "success" })
		.expect(201)
	assert.deepEqual(response.body, { saved: true })
})

test("REST endpoints use the same actionable validation policy", async () => {
	const response = await request(app.getHttpServer()).post("/rest/validation").send({}).expect(400)
	assert.equal(response.body.error.code, "BAD_REQUEST")
	assert.equal(response.body.error.message, "Name is required.\nChoose a valid date.")
})

test("REST endpoints explain database conflicts without returning query details", async () => {
	const response = await request(app.getHttpServer()).post("/rest/database").send({}).expect(409)
	assert.equal(response.body.error.code, "CONFLICT")
	assert.match(response.body.error.message, /already exists/i)
	assert.doesNotMatch(
		JSON.stringify(response.body),
		/private-password|private-token|insert into|stack|cause/
	)
})

test("unexpected REST failures have a recovery message and keep private diagnostics off the wire", async () => {
	const response = await request(app.getHttpServer()).post("/rest/unexpected").send({}).expect(500)
	assert.match(response.body.error.message, /retry or contact support/i)
	assert.doesNotMatch(
		JSON.stringify(response.body),
		/private-password|private-token|insert into|stack|cause/
	)
})

test("malformed JSON remains a client error through the global REST filter", async () => {
	const response = await request(app.getHttpServer())
		.post("/rest/validation")
		.set("Content-Type", "application/json")
		.send('{"name":')
		.expect(400)
	assert.equal(response.body.error.code, "BAD_REQUEST")
	assert.notEqual(response.body.error.message, "Internal server error")
})
