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
const nest = require("@nestjs/common")
const { betterAuth } = await import(pathToFileURL(require.resolve("better-auth")))
const { memoryAdapter } = await import(
	pathToFileURL(require.resolve("better-auth/adapters/memory"))
)
const { fromNodeHeaders } = await import(pathToFileURL(require.resolve("better-auth/node")))

function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Date,
			Error,
			...globals,
			require(name) {
				assert.ok(Object.hasOwn(imports, name), `Unexpected isolated-test import: ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}

const passwordPolicy = load("packages/contracts/src/password-policy.ts", { zod: require("zod") })
const deployment = load("packages/auth/src/deployment.ts", {}, { URL })
const appRoutes = load("packages/contracts/src/app-routes.ts")
const productIdentity = load("packages/contracts/src/product-identity.ts")
const workspaceContext = load("apps/backend/src/common/security/workspace-context.ts", {
	"@nestjs/common": nest,
	"node:async_hooks": require("node:async_hooks"),
})
const securityPolicy = load("apps/web/core/lib/security-policy.ts")

function memoryDatabase(data) {
	const modelNames = {
		users: "user",
		accounts: "account",
		sessions: "session",
		verifications: "verification",
	}
	const tableNames = [
		"users",
		"accounts",
		"companies",
		"branches",
		"passwordHistory",
		"securityEvents",
		"sessions",
		"userEsigns",
		"userPageAccess",
		"verifications",
	]
	const fields = [
		"id",
		"companyId",
		"branchId",
		"isActive",
		"status",
		"name",
		"email",
		"role",
		"isAdmin",
		"isSuspended",
		"lockedAt",
		"mustChangePassword",
		"userId",
		"providerId",
		"routePath",
		"expiresAt",
	]
	const tables = Object.fromEntries(
		tableNames.map(name => [
			name,
			{ $model: name, ...Object.fromEntries(fields.map(key => [key, key])) },
		])
	)
	const rows = table => (data[modelNames[table.$model] ?? table.$model] ??= [])
	const drizzle = {
		eq: (field, value) => ({ type: "eq", field, value }),
		inArray: (field, values) => ({ type: "in", field, values }),
		and: (...conditions) => ({ type: "and", conditions }),
		gt: (field, value) => ({ type: "gt", field, value }),
		isNull: field => ({ type: "isNull", field }),
		sql: (_parts, ...values) => ({ type: "sql", values }),
	}
	function matches(row, condition) {
		if (!condition) return true
		if (condition.type === "isNull")
			return row[condition.field] === null || row[condition.field] === undefined
		if (condition.type === "and") return condition.conditions.every(value => matches(row, value))
		if (condition.type === "in") return condition.values.includes(row[condition.field])
		if (condition.type === "gt") return row[condition.field] > condition.value
		if (condition.type === "eq") {
			if (condition.field?.type === "sql") return row.email?.toLowerCase() === condition.value
			return row[condition.field] === condition.value
		}
		throw new Error(`Unsupported isolated query: ${condition.type}`)
	}
	const db = {
		select: () => ({
			from: table => ({
				where: condition => {
					const selected = () => rows(table).filter(row => matches(row, condition))
					return {
						limit: async count => selected().slice(0, count),
						for: async () => selected(),
						then: (accept, fail) => Promise.resolve(selected()).then(accept, fail),
					}
				},
			}),
		}),
		insert: table => ({
			values: value => {
				const inserted = Array.isArray(value) ? value : [value]
				rows(table).push(...inserted)
				return {
					returning: async () => inserted,
					then: (accept, fail) => Promise.resolve().then(accept, fail),
				}
			},
		}),
		delete: table => ({
			where: async condition => {
				const stored = rows(table)
				for (let index = stored.length - 1; index >= 0; index--)
					if (matches(stored[index], condition)) stored.splice(index, 1)
			},
		}),
		transaction: async callback => callback(db),
	}
	return { db, tables, drizzle }
}

async function fixture() {
	const data = { user: [], account: [], session: [], verification: [] }
	const { db, tables, drizzle } = memoryDatabase(data)
	const actor = {
		id: "isolated-company-admin",
		companyId: "a3590360-4728-422a-a79a-afcc7956096e",
		name: "Isolated Company Admin",
		email: "company-admin@example.test",
		role: "super_administrator",
		isAdmin: true,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
	}
	data.user.push(actor)
	data.branches = [{ id: 7, companyId: actor.companyId, isActive: true, status: "active" }]
	let captured
	const config = load(
		"packages/auth/src/config.ts",
		{
			"./deployment.js": deployment,
			"./workspace-session.js": {
				workspaceSessionPlugin: () => ({ id: "isolated-workspace-session" }),
			},
			"node:fs": { existsSync: () => false },
			"node:path": { resolve },
			"@t3-oss/env-core": { createEnv: options => options.runtimeEnv },
			"better-auth": {
				betterAuth: options => {
					captured = options
					return {}
				},
			},
			"better-auth/adapters/drizzle": { drizzleAdapter: () => () => ({}) },
			"better-auth/api": { APIError: Error, createAuthMiddleware: callback => callback },
			"better-auth/cookies": { expireCookie: () => {} },
			"better-auth/plugins": { openAPI: () => ({}), twoFactor: () => ({}) },
			"drizzle-orm": drizzle,
			"nodemailer": {
				createTransport: () => ({
					sendMail: () => {
						throw new Error("Email is disabled in this test")
					},
				}),
			},
			"zod": require("zod"),
			"@repo/contracts/password-policy": passwordPolicy,
			"@repo/contracts/product-identity": productIdentity,
			"@repo/db/client": { createDBClient: () => db },
			"@repo/db/schema": tables,
		},
		{ process: { env: {}, cwd: () => root } }
	)
	config.createAuth()
	const origin = "http://managed-user.example.test"
	// Exercise the real password verifier, additional-field schema, and session flow.
	// Database-backed login hooks and email delivery are covered separately, not simulated here.
	const auth = betterAuth({
		baseURL: origin,
		basePath: "/auth",
		secret: "isolated-managed-account-credential-regression-6d81ae49c702",
		database: memoryAdapter(data),
		emailAndPassword: captured.emailAndPassword,
		user: captured.user,
		session: captured.session,
		disabledPaths: captured.disabledPaths,
		telemetry: { enabled: false },
		logger: { disabled: true },
	})
	const actorPolicy = load(
		"apps/backend/src/common/security/actor-policy.ts",
		{
			"@nestjs/common": nest,
			"drizzle-orm": drizzle,
			"@repo/db/client": { createDBClient: () => db },
			"@repo/db/schema": tables,
			"./workspace-context": workspaceContext,
		},
		{ process: { env: {} } }
	)
	const { UsersService } = load("apps/backend/src/modules/v1/users/users.service.ts", {
		"@nestjs/common": nest,
		"node:crypto": require("node:crypto"),
		"drizzle-orm": drizzle,
		"@repo/auth": { getAuth: () => auth },
		"@repo/contracts": appRoutes,
		"@repo/contracts/password-policy": passwordPolicy,
		"@repo/db/client": { createDBClient: () => db },
		"@repo/db/schema": tables,
		"@/common/security/actor-policy": actorPolicy,
		"@/common/security/password-breach-check": { assertPasswordNotBreached: async () => {} },
		"@/common/security/password-reset-rate-limit.exception": {},
		"../../upload/upload-policy": {},
		"../security-events/security-events.service": {},
		"./dto": {},
		"./dto/register-account.dto": {},
		"./email.service": {},
	})
	const service = Object.create(UsersService.prototype)
	service.db = db
	service.issuePasswordResetLink = async () => {}
	// Profile/grant hydration and workspace projection have their own tests; here
	// the real credential writer and installed password verifier stay under test.
	service.hydrateOne = async user => user
	const pageRequirement = load("apps/backend/src/common/security/require-any-page.ts", {
		"@nestjs/common": nest,
	})
	const branchScope = load("apps/backend/src/common/security/company-branch-scope.ts", {
		"@nestjs/common": nest,
		"drizzle-orm": drizzle,
		"@repo/db/client": { createDBClient: () => db },
		"./actor-policy": actorPolicy,
	})
	const { FreshActorGuard } = load("apps/backend/src/common/security/fresh-actor.guard.ts", {
		"@nestjs/common": nest,
		"@nestjs/core": {},
		"better-auth/node": { fromNodeHeaders },
		"drizzle-orm": drizzle,
		"@repo/auth": { getAuth: () => auth },
		"@repo/db/client": { createDBClient: () => db },
		"@repo/db/schema": tables,
		"./actor-policy": actorPolicy,
		"./company-branch-scope": branchScope,
		"./workspace-context": workspaceContext,
		"@repo/db/workspace-access": {
			resolveWorkspaceAccess: async () => {
				throw new Error("Ordinary accounts never resolve another company")
			},
			WorkspaceAccessError: class extends Error {},
		},
		"./page-access": {
			assertActionPageAccess: async () => {
				throw new Error("No unrelated page policy is exercised")
			},
		},
		"./require-any-page": pageRequirement,
	})
	const guard = new FreshActorGuard({ getAllAndOverride: () => undefined })
	async function signIn(email, password) {
		return auth.handler(
			new Request(`${origin}/auth/sign-in/email`, {
				method: "POST",
				headers: { "content-type": "application/json", origin },
				body: JSON.stringify({ email, password }),
			})
		)
	}
	function context(session, method, path) {
		const request = { session, method, path, headers: {} }
		return {
			getType: () => "http",
			getHandler() {},
			getClass() {},
			switchToHttp: () => ({ getRequest: () => request }),
		}
	}
	return { data, auth, actor, actorPolicy, service, guard, signIn, context }
}

for (const role of ["accountant", "super_administrator"]) {
	test(`a managed ${role} credential signs in through installed Better Auth and remains password-change guarded`, async () => {
		const f = await fixture()
		const password = "Isolated!Ledger2026"
		const created = await f.service.create(
			{
				name: "Synthetic Managed User",
				email: `managed-${role}@example.test`,
				password,
				role,
				branchId: role === "accountant" ? 7 : null,
				isSuspended: false,
				allowedRoutes: [...appRoutes.ACCOUNTANT_APP_ROUTE_PATHS],
			},
			f.actor.id
		)
		assert.equal(created.branchId, role === "accountant" ? 7 : null)
		const account = f.data.account.find(account => account.userId === created.id)
		assert.ok(account.id)
		assert.equal(account.accountId, created.id)
		assert.equal(account.providerId, "credential")
		assert.notEqual(account.password, password)
		const originalHash = account.password
		assert.equal(
			await (await f.auth.$context).password.verify({ hash: account.password, password }),
			true
		)
		const response = await f.signIn(created.email, password)
		assert.equal(response.status, 200)
		const body = await response.json()
		const expected = {
			id: created.id,
			companyId: f.actor.companyId,
			role,
			isAdmin: role === "super_administrator",
			mustChangePassword: true,
		}
		for (const [field, value] of Object.entries(expected))
			assert.equal(body.user[field], value, field)
		assert.equal(body.user.password, undefined)
		const cookie = response.headers
			.getSetCookie()
			.map(value => value.split(";")[0])
			.join("; ")
		assert.ok(cookie, "real sign-in must deliver a session cookie")
		const session = await f.auth.api.getSession({ headers: new Headers({ cookie }) })
		for (const [field, value] of Object.entries(expected))
			assert.equal(session.user[field], value, field)
		assert.equal(securityPolicy.requiresPasswordChange(session.user), true)
		await assert.rejects(
			f.actorPolicy.requireCurrentActor(created.id),
			/Change your password before continuing/
		)
		await assert.rejects(
			f.guard.canActivate(f.context(session, "POST", "/api/v1/sales-invoice")),
			/Change your password before continuing/
		)
		await assert.rejects(
			f.guard.canActivate(
				f.context(
					{ ...session, user: { ...session.user, mustChangePassword: false } },
					"POST",
					"/api/v1/sales-invoice"
				)
			),
			/Change your password before continuing/,
			"fresh account policy must reject a stale session that omits the required password change"
		)
		assert.equal(
			await f.guard.canActivate(f.context(session, "GET", `/api/v1/users/${created.id}`)),
			true
		)
		assert.equal(
			await f.guard.canActivate(
				f.context(session, "POST", `/api/v1/users/${created.id}/reset-password`)
			),
			true
		)
		assert.equal(f.data.account.length, 1, "sign-in cannot provision a duplicate credential")
		assert.equal(f.data.account[0].password, originalHash)
	})
}

test("the installed credential verifier rejects an incorrect password or mismatched accountId without creating a session", async () => {
	const f = await fixture()
	const password = "Isolated!Ledger2026"
	const created = await f.service.create(
		{
			name: "Synthetic Managed User",
			email: "managed@example.test",
			password,
			role: "accountant",
			branchId: 7,
		},
		f.actor.id
	)
	assert.equal((await f.signIn(created.email, "Wrong!Ledger2026")).status, 401)
	assert.equal(f.data.session.length, 0)
	const account = f.data.account.find(account => account.userId === created.id)
	account.accountId = created.email
	assert.equal((await f.signIn(created.email, password)).status, 401)
	assert.equal(f.data.session.length, 0)
	account.accountId = created.id
	assert.equal((await f.signIn(created.email, password)).status, 200)
	assert.equal(f.data.session.length, 1)
})
