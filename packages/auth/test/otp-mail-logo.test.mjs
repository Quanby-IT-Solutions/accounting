import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

/** Compile a TypeScript source and run it with an explicit import list. */
function loadSource(path, modules = {}, globals = {}) {
	const filename = resolve(root, path)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText
	const module = { exports: {} }
	vm.runInNewContext(
		compiled,
		{
			module,
			exports: module.exports,
			require(name) {
				if (Object.hasOwn(modules, name)) return modules[name]
				throw new Error(`Unexpected import: ${name}`)
			},
			URL,
			process: { env: {} },
			console: { error() {} },
			...globals,
		},
		{ filename }
	)
	return module.exports
}

/** Values made inside the vm context have its own prototypes; compare plain copies. */
const plain = value => JSON.parse(JSON.stringify(value))

const deployment = loadSource("packages/auth/src/deployment.ts")
const productIdentity = loadSource("packages/contracts/src/product-identity.ts")

/** createAuth() on-premise with SMTP, a capturing transport and a chosen set of existing files. */
function otpSender(existing, extraEnv = {}) {
	const environment = {
		BETTER_AUTH_SECRET: "synthetic-test-secret-synthetic-test-secret",
		BETTER_AUTH_URL: "http://accounting.lan",
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "http://accounting.lan",
		SMTP_HOST: "mail.lan",
		EMAIL_USER: "accounting@example.invalid",
		...extraEnv,
	}
	const sent = []
	const nodemailer = {
		createTransport: () => ({
			async sendMail(message) {
				if (message.attachments?.some(item => !existing.has(item.path)))
					throw new Error("ENOENT: attachment file does not exist")
				sent.push(message)
			},
		}),
	}
	const auth = loadSource(
		"packages/auth/src/config.ts",
		{
			"node:fs": { existsSync: path => existing.has(path) },
			"node:path": { resolve },
			"@t3-oss/env-core": { createEnv: () => environment },
			"better-auth": { betterAuth: options => options },
			"better-auth/adapters/drizzle": { drizzleAdapter: () => ({}) },
			"better-auth/api": { APIError: Error, createAuthMiddleware: handler => handler },
			"better-auth/cookies": { expireCookie() {} },
			"better-auth/plugins": {
				openAPI: options => ({ id: "openapi", options }),
				twoFactor: options => ({ id: "two-factor", options }),
			},
			"drizzle-orm": { eq() {} },
			nodemailer,
			"zod": { z: { string: () => ({ optional() {} }) } },
			"@repo/contracts/password-policy": { MIN_PASSWORD_LENGTH: 12, MAX_PASSWORD_LENGTH: 128 },
			"@repo/contracts/product-identity": productIdentity,
			"@repo/db/client": { createDBClient: () => ({}) },
			"@repo/db/schema": {},
			"./deployment.js": deployment,
			"./workspace-session.js": { workspaceSessionPlugin: () => ({ id: "workspace-session" }) },
		},
		{ process: { env: environment, cwd: () => "/srv/backend" } }
	)
	const plugin = auth.createAuth().plugins.find(item => item.id === "two-factor")
	return {
		sent,
		send: () =>
			plugin.options.otpOptions.sendOTP(
				{ user: { email: "operator@example.invalid", name: "Operator" }, otp: "123456" },
				{ body: { purpose: "login" } }
			),
	}
}

test("ACC-1: with no logo file the login code is still sent, without an attachment", async () => {
	const mail = otpSender(new Set())
	await mail.send()
	assert.equal(mail.sent.length, 1)
	assert.deepEqual(plain(mail.sent[0].attachments), [])
	assert.match(mail.sent[0].html, /123456/)
	assert.match(mail.sent[0].subject, /Login Verification Code/)
})

test("ACC-1: a logo found next to the backend is attached as before", async () => {
	// electronic-invoicing merge (2026-12-13): the mail carries the invoices.ph logo.
	const logo = "/srv/backend/dist/assets/invoices-ph-horizontal-email.png"
	const mail = otpSender(new Set([logo]))
	await mail.send()
	assert.deepEqual(plain(mail.sent[0].attachments), [
		{ filename: "invoices-ph-logo.png", path: logo, cid: "invoices-ph-logo" },
	])
})

test("ACC-1: a LOGO_PATH that does not exist no longer blocks the code", async () => {
	const mail = otpSender(new Set(), { LOGO_PATH: "/missing/logo.png" })
	await mail.send()
	assert.deepEqual(plain(mail.sent[0].attachments), [])
})
