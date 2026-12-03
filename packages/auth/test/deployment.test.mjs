import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../../..")
const require = createRequire(resolve(root, "package.json"))
const ts = require("typescript")
const authRequire = createRequire(resolve(root, "packages/auth/package.json"))

function loadSource(path, modules = {}, globals = {}) {
	const filename = resolve(root, path)
	const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
			experimentalDecorators: true,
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

const deployment = loadSource("packages/auth/src/deployment.ts")
const productIdentity = loadSource("packages/contracts/src/product-identity.ts")
const cloudMail = {
	EMAIL_USER: "sender@example.invalid",
	EMAIL_PASS: "synthetic-test-mail-password",
	GOOGLE_CLIENT_ID: "synthetic-test-client",
	GOOGLE_CLIENT_SECRET: "synthetic-test-secret",
}

function fixture(environment) {
	const transports = []
	const sent = []
	const nodemailer = {
		createTransport(options) {
			transports.push(options)
			return {
				async sendMail(message) {
					sent.push(message)
				},
			}
		},
	}
	const auth = loadSource(
		"packages/auth/src/config.ts",
		{
			"node:fs": { existsSync: () => false },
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
			"nodemailer": nodemailer,
			"zod": { z: { string: () => ({ optional() {} }) } },
			"@repo/contracts/password-policy": { MIN_PASSWORD_LENGTH: 12, MAX_PASSWORD_LENGTH: 128 },
			"@repo/contracts/product-identity": productIdentity,
			"@repo/db/client": { createDBClient: () => ({}) },
			"@repo/db/schema": {},
			"./deployment.js": deployment,
			"./workspace-session.js": { workspaceSessionPlugin: () => ({ id: "workspace-session" }) },
		},
		{ process: { env: environment, cwd: () => root } }
	)
	const email = loadSource(
		"apps/backend/src/modules/v1/users/email.service.ts",
		{
			"@nestjs/common": { Injectable: () => target => target },
			"node:fs": { existsSync: () => false },
			"node:path": { resolve },
			"nodemailer": nodemailer,
			"@repo/auth/deployment": deployment,
			"@repo/contracts/product-identity": productIdentity,
			"./email": {
				buildForgotPasswordLinkEmailTemplate: () => "synthetic-mail",
				buildResetPasswordEmailTemplate: () => "synthetic-mail",
				buildTwoFactorCodeEmailTemplate: () => "synthetic-mail",
			},
		},
		{ process: { env: environment, cwd: () => root } }
	)
	return { options: auth.createAuth(), email: new email.EmailService(), transports, sent }
}

test("on-premise HTTP login uses its explicit origin, local cookies, and no Google provider", () => {
	const { options } = fixture({
		...cloudMail,
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "http://accounting.lan:3001",
	})
	assert.equal(options.baseURL, "http://accounting.lan:3001")
	assert.equal(options.advanced.useSecureCookies, false)
	assert.deepEqual(Object.keys(options.socialProviders), [])
	assert.equal(options.emailAndPassword.enabled, true)
	assert.ok(options.plugins.some(plugin => plugin.id === "two-factor"))
})

test("on-premise HTTPS keeps secure cookies and all modes use the accounting namespace", () => {
	const local = fixture({ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL: "https://accounting.lan" })
	assert.equal(local.options.advanced.useSecureCookies, true)
	const cloud = fixture(cloudMail)
	assert.equal(cloud.options.advanced.cookiePrefix, deployment.ACCOUNTING_AUTH_COOKIE_PREFIX)
	assert.equal(cloud.options.advanced.useSecureCookies, undefined)
	assert.equal(cloud.options.baseURL, undefined)
	assert.equal(cloud.options.socialProviders.google.clientId, cloudMail.GOOGLE_CLIENT_ID)
	assert.equal(cloud.options.socialProviders.google.disableSignUp, true)
})

test("installed Better Auth emits usable HTTP LAN cookies and secure HTTPS cookies", async () => {
	const { getCookies } = await import(
		pathToFileURL(authRequire.resolve("better-auth/cookies")).href
	)
	for (const [FRONTEND_URL, secure, name] of [
		["http://accounting.lan:3001", false, "quanby-accounting.session_token"],
		["https://accounting.lan", true, "__Secure-quanby-accounting.session_token"],
	]) {
		const { options } = fixture({ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL })
		const cookie = getCookies(options).sessionToken
		assert.equal(cookie.name, name)
		assert.equal(cookie.attributes.secure, secure)
		assert.equal(cookie.attributes.httpOnly, true)
		assert.equal(cookie.attributes.sameSite, "lax")
		assert.equal(cookie.attributes.path, "/")
	}
})

test("invalid or absent on-premise frontend origins fail before auth initialization", () => {
	for (const FRONTEND_URL of [
		undefined,
		"",
		"relative",
		"file:///tmp/app",
		"http://user:pass@host",
		"http://host/path",
		"http://host?query=1",
		"http://host/#hash",
	]) {
		assert.throws(() =>
			deployment.getAuthDeploymentSettings({ DEPLOYMENT_MODE: "onpremise", FRONTEND_URL })
		)
	}
	assert.throws(() => deployment.getAuthDeploymentSettings({ DEPLOYMENT_MODE: "onprem" }))
})

test("inherited Gmail credentials cannot create or send mail without an explicit on-premise SMTP host", async () => {
	const local = fixture({
		...cloudMail,
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "http://localhost:3001",
	})
	assert.equal(local.transports.length, 0)
	const plugin = local.options.plugins.find(plugin => plugin.id === "two-factor")
	await assert.rejects(
		plugin.options.otpOptions.sendOTP({
			user: { email: "operator@example.invalid" },
			otp: "123456",
		}),
		/Mail delivery is unavailable/
	)
	assert.equal(
		(await local.email.sendTwoFactorCodeEmail("operator@example.invalid", "Operator", "123456"))
			.success,
		false
	)
	assert.equal(local.sent.length, 0)
})

test("an explicit LAN SMTP relay supports OTP and notifications without Gmail or credentials", async () => {
	const local = fixture({
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "http://accounting.lan",
		SMTP_HOST: "mail.lan",
		EMAIL_USER: "accounting@example.invalid",
	})
	assert.equal(local.transports.length, 2)
	for (const transport of local.transports) {
		assert.equal(transport.host, "mail.lan")
		assert.equal(transport.port, 25)
		assert.equal(transport.secure, false)
		assert.equal(transport.service, undefined)
		assert.equal(transport.auth, undefined)
		assert.equal(transport.connectionTimeout, 5000)
	}
	const plugin = local.options.plugins.find(plugin => plugin.id === "two-factor")
	await plugin.options.otpOptions.sendOTP({
		user: { email: "operator@example.invalid", name: "Operator" },
		otp: "123456",
	})
	assert.equal(
		(await local.email.sendTwoFactorCodeEmail("operator@example.invalid", "Operator", "123456"))
			.success,
		true
	)
	assert.equal(local.sent.length, 2)
	assert.match(local.sent[0].from, /accounting@example.invalid/)
})

test("explicit SMTP TLS and optional credentials are honored, while invalid settings reject", () => {
	const environment = {
		DEPLOYMENT_MODE: "onpremise",
		SMTP_HOST: "mail.lan",
		EMAIL_USER: "sender@example.invalid",
		EMAIL_PASS: "synthetic-test-mail-password",
		SMTP_SECURE: "true",
		SMTP_PORT: "2465",
	}
	const mail = deployment.getMailDeliveryConfiguration(environment)
	assert.equal(mail.transport.secure, true)
	assert.equal(mail.transport.port, 2465)
	assert.equal(mail.transport.auth.user, environment.EMAIL_USER)
	for (const overrides of [
		{ SMTP_PORT: "0" },
		{ SMTP_PORT: "65536" },
		{ SMTP_PORT: "25x" },
		{ SMTP_SECURE: "yes" },
		{ SMTP_HOST: "https://mail.lan" },
	]) {
		assert.throws(() => deployment.getMailDeliveryConfiguration({ ...environment, ...overrides }))
	}
})

test("empty hybrid SMTP aliases preserve the backend relay and explicit aliases override as a group", () => {
	const environment = {
		DEPLOYMENT_MODE: "onpremise",
		SMTP_HOST: "existing.lan",
		SMTP_PORT: "2465",
		SMTP_SECURE: "true",
		EMAIL_USER: "sender@example.invalid",
		HYBRID_SMTP_HOST: "",
		HYBRID_SMTP_PORT: "",
		HYBRID_SMTP_SECURE: "",
	}
	const existing = deployment.getMailDeliveryConfiguration(environment)
	assert.equal(existing.transport.host, "existing.lan")
	assert.equal(existing.transport.port, 2465)
	assert.equal(existing.transport.secure, true)
	const overridden = deployment.getMailDeliveryConfiguration({
		...environment,
		HYBRID_SMTP_HOST: "new.lan",
	})
	assert.equal(overridden.transport.host, "new.lan")
	assert.equal(overridden.transport.port, 25)
	assert.equal(overridden.transport.secure, false)
	for (const overrides of [
		{ HYBRID_SMTP_HOST: "https://mail.lan" },
		{ HYBRID_SMTP_HOST: "mail.lan", HYBRID_SMTP_PORT: "65536" },
		{ HYBRID_SMTP_HOST: "mail.lan", HYBRID_SMTP_SECURE: "yes" },
	]) {
		assert.throws(() => deployment.getMailDeliveryConfiguration({ ...environment, ...overrides }))
	}
})

test("explicit hybrid Gmail relay supports laptop OTP with inherited email credentials", async () => {
	const local = fixture({
		...cloudMail,
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "http://localhost:3001",
		HYBRID_SMTP_HOST: "smtp.gmail.com",
		HYBRID_SMTP_PORT: "465",
		HYBRID_SMTP_SECURE: "true",
	})
	for (const transport of local.transports) {
		assert.equal(transport.host, "smtp.gmail.com")
		assert.equal(transport.port, 465)
		assert.equal(transport.secure, true)
		assert.equal(transport.auth.user, cloudMail.EMAIL_USER)
	}
	const plugin = local.options.plugins.find(plugin => plugin.id === "two-factor")
	await plugin.options.otpOptions.sendOTP({
		user: { email: "operator@example.invalid" },
		otp: "123456",
	})
	assert.equal(local.sent.length, 1)
})

test("cloud mode retains Gmail delivery with existing email credentials", async () => {
	const cloud = fixture({
		...cloudMail,
		SMTP_HOST: "ignored.lan",
		HYBRID_SMTP_HOST: "ignored-hybrid.lan",
	})
	for (const transport of cloud.transports) {
		assert.equal(transport.service, "Gmail")
		assert.equal(transport.host, "smtp.gmail.com")
		assert.equal(transport.secure, true)
		assert.equal(transport.auth.user, cloudMail.EMAIL_USER)
	}
	assert.equal(
		(await cloud.email.sendPasswordResetEmail("operator@example.invalid", "Operator")).success,
		true
	)
	assert.equal(cloud.sent.length, 1)
})
