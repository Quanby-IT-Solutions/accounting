import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "apps/backend/package.json"))
const ts = require("typescript")
function load(path, imports) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}
const policy = load("packages/contracts/src/password-policy.ts", { zod: require("zod") })
const dependencies = {
	"zod": require("zod"),
	"nestjs-zod": require("nestjs-zod"),
	"@repo/contracts/password-policy": policy,
}
const { RegisterAccountSchema } = load(
	"apps/backend/src/modules/v1/users/dto/register-account.dto.ts",
	dependencies
)
const { RegisterSchema } = load(
	"apps/web/features/auth/register/api/register.schema.ts",
	dependencies
)
const routePolicy = {
	APP_ROUTE_PATHS: ["/dashboard"],
	ACCOUNTANT_APP_ROUTE_PATHS: ["/dashboard"],
	DASHBOARD_ROUTE: "/dashboard",
}
const userPolicy = { ...routePolicy, APP_ROLES: ["accountant", "super_administrator"] }
const contractSchemas = load("packages/contracts/src/modules/v1/users/users.schema.ts", {
	...dependencies,
	"../../../password-policy.js": policy,
	"../../../app-roles.js": userPolicy,
	"../../../app-routes.js": routePolicy,
})
const { CreateUserDto } = load("apps/backend/src/modules/v1/users/dto/create-user.dto.ts", {
	...dependencies,
	"@repo/contracts": userPolicy,
})
const { UpdateUserDto } = load("apps/backend/src/modules/v1/users/dto/update-user.dto.ts", {
	...dependencies,
	"@repo/contracts": userPolicy,
})

test("invitation schemas normalize identity and preserve active or inactive creation", () => {
	for (const schema of [CreateUserDto.schema, contractSchemas.CreateUserSchema]) {
		const input = {
			name: "  Company Accountant  ",
			email: "  ACCOUNTANT@example.test  ",
			password: "Mn7!vR2#kL9$",
		}
		const parsed = schema.parse(input)
		assert.equal(parsed.name, "Company Accountant")
		assert.equal(parsed.email, "accountant@example.test")
		assert.equal(parsed.role, "accountant")
		assert.equal(parsed.isSuspended, false)
		assert.equal(schema.parse({ ...input, isSuspended: true }).isSuspended, true)
		assert.equal(schema.safeParse({ ...input, name: "   " }).success, false)
	}
})

test("update schemas reject blank display names and normalize email before duplicate checks", () => {
	for (const schema of [UpdateUserDto.schema, contractSchemas.UpdateUserSchema]) {
		const input = { id: "member", email: "  NEW@example.test  ", name: "  Updated Name  " }
		const parsed = schema.parse(input)
		assert.equal(parsed.name, "Updated Name")
		assert.equal(parsed.email, "new@example.test")
		assert.equal(schema.safeParse({ ...input, name: "   " }).success, false)
	}
})

test("user response company IDs support persisted text identifiers as well as UUIDs", () => {
	const companyId = contractSchemas.UserSchema.shape.companyId
	assert.equal(companyId.parse("quanby-company-demo"), "quanby-company-demo")
	assert.equal(
		companyId.parse("8d2f1805-18f0-4ce8-908f-15fe3f2a2eb1"),
		"8d2f1805-18f0-4ce8-908f-15fe3f2a2eb1"
	)
	assert.equal(companyId.parse(null), null)
})

for (const password of [
	"Abcdefgh1!", // Previous eight-character boundary.
	"onlylowercase123!",
	"ONLYUPPERCASE123!",
	"NoNumbersHere!",
	"NoSpecialHere123",
	"Password123!",
	"P@ssword2026!",
	"Welcome12345!",
	"Qwerty123456!",
	"A1!" + "x".repeat(126),
]) {
	test(`registration and shared new-password validation reject weak input ${password.slice(0, 6)}`, () => {
		assert.equal(policy.NewPasswordSchema.safeParse(password).success, false)
		for (const schema of [RegisterAccountSchema, RegisterSchema])
			assert.equal(
				schema.safeParse({ name: "Owner", email: "owner@example.test", password }).success,
				false
			)
		for (const schema of [CreateUserDto.schema, contractSchemas.CreateUserSchema])
			assert.equal(
				schema.safeParse({ name: "Owner", email: "owner@example.test", password }).success,
				false
			)
		assert.equal(
			contractSchemas.ResetPasswordSchema.safeParse({ id: "owner", newPassword: password }).success,
			false
		)
		assert.equal(
			contractSchemas.ForgotPasswordResetSchema.safeParse({
				email: "owner@example.test",
				token: "a".repeat(64),
				newPassword: password,
			}).success,
			false
		)
	})
}

test("12 and 128 character passwords use one policy without trimming password characters", () => {
	for (const password of ["Mn7!vR2#kL9$", "A1!" + "x".repeat(125), " Space-6-Words! "])
		assert.equal(policy.NewPasswordSchema.parse(password), password)
	assert.equal(policy.getPasswordChecks("Words1 With Spaces").hasSpecial, false)
})

test("a pre-existing short password can still sign in with the stronger new-password configuration", async () => {
	const { betterAuth } = await import(pathToFileURL(require.resolve("better-auth")))
	const { memoryAdapter } = await import(
		pathToFileURL(require.resolve("better-auth/adapters/memory"))
	)
	const data = { user: [], account: [], session: [], verification: [] }
	const auth = betterAuth({
		baseURL: "http://legacy-password.example.test",
		secret: "isolated-legacy-test-secret-123456789012345678901234567890",
		database: memoryAdapter(data),
		emailAndPassword: {
			enabled: true,
			minPasswordLength: policy.MIN_PASSWORD_LENGTH,
			maxPasswordLength: policy.MAX_PASSWORD_LENGTH,
		},
	})
	const password = "legacy08"
	const hash = await (await auth.$context).password.hash(password)
	data.user.push({
		id: "existing",
		name: "Owner",
		email: "owner@example.test",
		emailVerified: true,
		createdAt: new Date(),
		updatedAt: new Date(),
	})
	data.account.push({
		id: "existing-credential",
		userId: "existing",
		accountId: "existing",
		providerId: "credential",
		password: hash,
		createdAt: new Date(),
		updatedAt: new Date(),
	})
	const result = await auth.api.signInEmail({ body: { email: "owner@example.test", password } })
	assert.equal(result.user.id, "existing")
	assert.equal(data.account[0].password, hash)
})

test("controlled credential rejections preserve 400 and 503 through the installed oRPC error type", async () => {
	const { ORPCError } = await import(pathToFileURL(require.resolve("@orpc/server")))
	const nest = require("@nestjs/common")
	const apiError = load("apps/backend/src/common/security/api-error.ts", { "@nestjs/common": nest })
	const errorDetails = load("apps/backend/src/common/security/http-error-details.ts", {
		"@nestjs/common": nest,
	})
	const { withHttpErrors } = load("apps/backend/src/common/security/orpc-http-error.ts", {
		"@nestjs/common": {
			...nest,
			Logger: class {
				error() {}
			},
		},
		"@orpc/server": { ORPCError },
		"./api-error": apiError,
		"./http-error-details": errorDetails,
	})
	for (const [error, code, status] of [
		[new nest.BadRequestException("Choose another password"), "BAD_REQUEST", 400],
		[
			new nest.ServiceUnavailableException("Password security check is temporarily unavailable"),
			"SERVICE_UNAVAILABLE",
			503,
		],
	]) {
		await assert.rejects(
			withHttpErrors(async () => {
				throw error
			}),
			result => {
				assert.ok(result instanceof ORPCError)
				assert.equal(result.code, code)
				assert.equal(result.status, status)
				assert.equal(result.message, error.message)
				return true
			}
		)
	}
	const unknown = new Error("Internal error")
	await assert.rejects(
		withHttpErrors(async () => {
			throw unknown
		}),
		error => {
			assert.ok(error instanceof ORPCError)
			assert.equal(error.code, "INTERNAL_SERVER_ERROR")
			assert.equal(error.status, 500)
			assert.equal(error.cause, unknown)
			assert.notEqual(error.message, unknown.message)
			assert.match(error.message, /retry|contact support/i)
			return true
		}
	)
})
