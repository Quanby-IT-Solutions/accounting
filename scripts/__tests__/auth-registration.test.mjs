import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const webRequire = createRequire(resolve(root, "apps/web/package.json"))
const backendRequire = createRequire(resolve(root, "apps/backend/package.json"))
const ts = webRequire("typescript")
function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			...globals,
			require: name => {
				if (!(name in imports)) throw new Error(`Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}
const passwordPolicy = load("packages/contracts/src/password-policy.ts", {
	zod: backendRequire("zod"),
})
const apiErrors = load("apps/web/core/lib/api-error.ts")
const authErrors = load("apps/web/features/auth/api/auth-error.ts", {
	"@/core/lib/api-error": apiErrors,
})
const input = {
	name: " Example Owner ",
	email: " OWNER@example.test ",
	password: "Synthetic-test-password-123",
}

function hooks({
	response = new Response(JSON.stringify({ id: "new-owner" }), { status: 201 }),
	signIn = async () => ({ data: { user: { id: "new-owner" } } }),
	search = "",
} = {}) {
	const requests = [],
		logins = [],
		destinations = [],
		errors = []
	const authClient = {
		signIn: {
			email: async data => {
				logins.push(data)
				return signIn(data)
			},
		},
	}
	const imports = {
		"@/core/lib/return-path": load("apps/web/core/lib/return-path.ts"),
		"@tanstack/react-query": {
			useMutation: options => options,
			useQueryClient: () => ({ invalidateQueries() {} }),
		},
		"@/services/better-auth/auth-client": { authClient },
		"@/features/auth/api/auth-error": authErrors,
		"@/features/auth/api/session.hooks": { sessionKeys: { all: ["session"] } },
		"@/services/orpc/client": { orpc: {} },
	}
	const globals = {
		fetch: async (url, options) => {
			requests.push({ url, ...options })
			return response
		},
		window: { location: { search, assign: path => destinations.push(path) } },
		console: { error: (...args) => errors.push(args) },
	}
	const registration = load(
		"apps/web/features/auth/register/api/register.hooks.ts",
		imports,
		globals
	).useRegisterMutation()
	const login = load(
		"apps/web/features/auth/login/api/login.hooks.ts",
		imports,
		globals
	).useLoginMutation()
	return { registration, login, requests, logins, destinations, errors }
}

test("registration uses the application endpoint, signs in once and opens the application", async () => {
	const f = hooks()
	const result = await f.registration.mutationFn({
		...input,
		companyId: "another-company",
		isAdmin: true,
	})
	f.registration.onSuccess(result)
	assert.equal(f.registration.retry, false)
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].url, "/api/v1/registration")
	assert.deepEqual(JSON.parse(f.requests[0].body), {
		name: "Example Owner",
		email: "owner@example.test",
		password: input.password,
	})
	assert.equal(f.logins.length, 1)
	assert.equal(f.logins[0].rememberMe, true)
	assert.deepEqual(f.destinations, ["/onboarding"])
})

test("email login requests a persistent session and still redirects only after confirmed success", async () => {
	const f = hooks()
	const result = await f.login.mutationFn({ email: input.email, password: input.password })
	assert.equal(f.logins.length, 1)
	assert.equal(f.logins[0].rememberMe, true)
	assert.equal(f.logins[0].email, input.email)
	assert.equal(f.logins[0].password, input.password)
	assert.deepEqual(f.destinations, [])
	await f.login.onSuccess(result)
	assert.deepEqual(f.destinations, ["/dashboard"])
	assert.equal(f.logins[0].callbackURL, "/dashboard")
})

test("email login returns to the invoice that was scanned before sign-in", async () => {
	const invoice = "/accounting/sales-invoice?invoice=42"
	const f = hooks({ search: `?redirect=${encodeURIComponent(invoice)}` })
	const result = await f.login.mutationFn({ email: input.email, password: input.password })
	assert.equal(f.logins[0].callbackURL, invoice)
	assert.deepEqual(f.destinations, [])
	await f.login.onSuccess(result)
	assert.deepEqual(f.destinations, [invoice])
})

test("email login ignores an external return address", async () => {
	const f = hooks({ search: "?redirect=https%3A%2F%2Fevil.example%2Fphish" })
	const result = await f.login.mutationFn({ email: input.email, password: input.password })
	await f.login.onSuccess(result)
	assert.deepEqual(f.destinations, ["/dashboard"])
	assert.equal(f.logins[0].callbackURL, "/dashboard")
})

test("duplicate registration shows the server reason and never attempts sign-in", async () => {
	const f = hooks({
		response: new Response(
			JSON.stringify({
				success: false,
				error: {
					code: "ConflictException",
					message: "An account with this email already exists. Please sign in.",
				},
			}),
			{ status: 409 }
		),
	})
	await assert.rejects(f.registration.mutationFn(input), /already exists. Please sign in/)
	assert.equal(f.logins.length, 0)
	assert.deepEqual(f.destinations, [])
})

for (const signIn of [
	async () => ({ error: {} }),
	async () => {
		throw new Error("Network unavailable")
	},
]) {
	test("a committed account with failed auto-login redirects to sign-in without repeating registration", async () => {
		const f = hooks({ signIn })
		const result = await f.registration.mutationFn(input)
		f.registration.onSuccess(result)
		assert.equal(f.requests.length, 1)
		assert.equal(result.signedIn, false)
		assert.deepEqual(f.destinations, ["/login?registered=1&redirect=%2Fonboarding"])
	})
}

test("empty login failures display a fallback without producing the console overlay or logging credentials", async () => {
	const f = hooks({ signIn: async () => ({ error: {} }) })
	await assert.rejects(f.login.mutationFn(input), /Failed to sign in/)
	assert.equal(f.login.retry, false)
	assert.equal(f.logins.length, 1)
	assert.deepEqual(f.errors, [])
	assert.deepEqual(f.destinations, [])
})

test("native and nested authentication failures are readable", () => {
	assert.equal(
		authErrors.getAuthErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" }, "fallback"),
		"Invalid username and/or password"
	)
	assert.equal(
		authErrors.getAuthErrorMessage(
			{ error: { message: ["Name is required", "Email is invalid"] } },
			"fallback"
		),
		"Name is required\nEmail is invalid"
	)
	assert.match(authErrors.getAuthErrorMessage({ status: 429 }, "fallback"), /Too many attempts/)
	assert.match(authErrors.getAuthErrorMessage({ status: 502 }, "fallback"), /unavailable/)
})

test("the registration service's real password hash works with installed Better Auth sign-in", async () => {
	const { betterAuth } = await import(pathToFileURL(backendRequire.resolve("better-auth")))
	const { memoryAdapter } = await import(
		pathToFileURL(backendRequire.resolve("better-auth/adapters/memory"))
	)
	const data = { user: [], account: [], session: [], verification: [] }
	const auth = betterAuth({
		baseURL: "http://registration.example.test",
		basePath: "/auth",
		secret: "isolated-registration-test-secret-12345678901234567890",
		database: memoryAdapter(data),
		emailAndPassword: { enabled: true },
	})
	const tables = Object.fromEntries(
		[
			"users",
			"accounts",
			"passwordHistory",
			"userPageAccess",
			"securityEvents",
			"sessions",
			"verifications",
			"userEsigns",
		].map(name => [name, { name, email: "email" }])
	)
	const { RegisterAccountSchema } = load(
		"apps/backend/src/modules/v1/users/dto/register-account.dto.ts",
		{
			"nestjs-zod": backendRequire("nestjs-zod"),
			"zod": backendRequire("zod"),
			"@repo/contracts/password-policy": passwordPolicy,
		}
	)
	const { UsersService } = load("apps/backend/src/modules/v1/users/users.service.ts", {
		"@nestjs/common": backendRequire("@nestjs/common"),
		"node:crypto": backendRequire("node:crypto"),
		"drizzle-orm": { and: () => {}, eq: () => {}, inArray: () => {}, sql: () => {} },
		"@repo/auth": { getAuth: () => auth },
		"@repo/auth/onboarding-admin": { isDesignatedGoogleOnboardingReviewer: () => false },
		"@repo/contracts/password-policy": passwordPolicy,
		"@/common/security/password-breach-check": { assertPasswordNotBreached: async () => {} },
		"@/common/security/password-reset-rate-limit.exception": {},
		"@repo/contracts": {
			APP_ROUTE_PATHS: ["/dashboard"],
			CORE_APP_ROUTE_PATHS: ["/dashboard"],
			DASHBOARD_ROUTE: "/dashboard",
		},
		"@repo/db/client": { createDBClient: () => ({}) },
		"@repo/db/schema": tables,
		"@/common/security/actor-policy": {},
		// mobile-app merge: the users service also reads the SET-9 self-profile rule.
		"@/common/security/self-profile": { isSelfProfileChange: () => false },
		"../../upload/upload-policy": {},
		"../security-events/security-events.service": {},
		"./dto": {},
		"./email.service": {},
		"./email/link-url": {},
		"./dto/register-account.dto": { RegisterAccountSchema },
	})
	const service = Object.create(UsersService.prototype)
	service.consumeResetBudget = async () => ({ allowed: true, retryAfterSeconds: 0 })
	service.db = {
		transaction: async callback =>
			callback({
				execute: async () => {},
				select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
				delete: () => ({ where: async () => {} }),
				insert: table => ({
					values: async value => {
						if (table === tables.users)
							data.user.push({ ...value, createdAt: new Date(), updatedAt: new Date() })
						if (table === tables.accounts)
							data.account.push({ ...value, createdAt: new Date(), updatedAt: new Date() })
					},
				}),
			}),
	}
	const created = await service.register(input, "isolated-test")
	assert.notEqual(data.account[0].password, input.password)
	const response = await auth.handler(
		new Request("http://registration.example.test/auth/sign-in/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: created.email, password: input.password }),
		})
	)
	assert.equal(response.status, 200)
	const body = await response.json()
	assert.equal(body.user.id, created.id)
	assert.ok(response.headers.get("set-cookie"), "a fresh sign-in session cookie is returned")
	const session = await auth.api.getSession({
		headers: new Headers({
			cookie: response.headers
				.getSetCookie()
				.map(value => value.split(";")[0])
				.join("; "),
		}),
	})
	assert.equal(session.user.id, created.id)
})
