import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const backendRequire = createRequire(resolve(root, "apps/backend/package.json"))
const ts = backendRequire("typescript")
const nest = backendRequire("@nestjs/common")
const { Test } = backendRequire("@nestjs/testing")
const request = backendRequire("supertest")
const orpcNest = await import(pathToFileURL(backendRequire.resolve("@orpc/nest")))
const orpcServer = await import(pathToFileURL(backendRequire.resolve("@orpc/server")))
const contracts = await import(pathToFileURL(backendRequire.resolve("@repo/contracts")))

function load(path, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
				emitDecoratorMetadata: true,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Reflect,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const rateLimit = load("apps/backend/src/common/security/password-reset-rate-limit.exception.ts", {
	"@nestjs/common": nest,
})
const apiError = load("apps/backend/src/common/security/api-error.ts", { "@nestjs/common": nest })
const errorDetails = load("apps/backend/src/common/security/http-error-details.ts", {
	"@nestjs/common": nest,
})
const errorMapping = load("apps/backend/src/common/security/orpc-http-error.ts", {
	"@nestjs/common": {
		...nest,
		Logger: class {
			error() {}
		},
	},
	"@orpc/server": orpcServer,
	"./api-error": apiError,
	"./http-error-details": errorDetails,
})
class UsersService {}
const { UsersController } = load("apps/backend/src/modules/v1/users/users.controller.ts", {
	"@nestjs/common": nest,
	"@orpc/nest": orpcNest,
	"@orpc/server": orpcServer,
	"@thallesp/nestjs-better-auth": {
		AllowAnonymous: () => () => {},
		Session: () => () => {},
	},
	"@repo/contracts": contracts,
	"@/common/security/actor-policy": { isPlatformAdministrator: () => false },
	// mobile-app (SET-9): the controller marks its audited refusals.
	"@/common/security/audit-page-denial": { AuditPageDenial: () => () => {} },
	"@/common/security/require-any-page": { RequireUserAdministration: () => () => {} },
	"@/common/security/orpc-http-error": errorMapping,
	"@/common/security/password-reset-rate-limit.exception": rateLimit,
	"@/config/api-versions.config": { v1: contracts.v1Contract },
	"./users.service": { UsersService },
})

test("password reset preserves HTTP429 and Retry-After through the real Nest/oRPC handler", async () => {
	let limited = false
	const calls = []
	const service = {
		requestForgotPassword: async (email, sourceIp) => {
			calls.push({ email, sourceIp })
			if (limited) throw new rateLimit.PasswordResetRateLimitException(317)
			return { message: "If this address is registered, a password reset link will be sent." }
		},
	}
	const module = await Test.createTestingModule({
		imports: [orpcNest.ORPCModule.forRoot({})],
		controllers: [UsersController],
		providers: [{ provide: UsersService, useValue: service }],
	}).compile()
	const app = module.createNestApplication({ logger: false })
	app.setGlobalPrefix("api")
	await app.init()
	try {
		const path = `/api${contracts.v1Contract.users.requestForgotPassword["~orpc"].route.path}`
		assert.equal(path, "/api/v1/users/forgot-password/request")
		const successful = []
		for (const email of ["registered@example.test", "unknown@example.test"]) {
			const response = await request(app.getHttpServer())
				.post(path)
				.set("X-Forwarded-For", "192.0.2.99")
				.send({ email })
			assert.equal(response.status, 200)
			assert.equal(response.headers["retry-after"], undefined)
			successful.push(response.body)
		}
		assert.deepEqual(successful[0], successful[1])
		assert.ok(
			calls.every(call => call.sourceIp !== "192.0.2.99"),
			"caller cannot forge its IP"
		)
		limited = true
		const rejected = []
		for (const email of ["registered@example.test", "unknown@example.test"]) {
			const response = await request(app.getHttpServer()).post(path).send({ email })
			assert.equal(response.status, 429)
			assert.equal(response.headers["retry-after"], "317")
			assert.equal(response.body.code, "TOO_MANY_REQUESTS")
			assert.equal(
				response.body.message,
				"Too many password reset requests. Please try again later."
			)
			assert.ok(!JSON.stringify(response.body).includes(email))
			rejected.push(response.body)
		}
		assert.deepEqual(rejected[0], rejected[1])
	} finally {
		await app.close()
	}
})
