import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { getMailDeliveryConfiguration } from "../dist/deployment.js"

const environment = {
	EMAIL_USER: "smtp-user@example.test",
	EMAIL_PASS: "synthetic-smtp-password",
	RESEND_API_KEY: "re_synthetic_test_key",
	RESEND_FROM_EMAIL: "Accounting <noreply@example.test>",
}

const message = {
	from: '"Existing brand" <smtp-user@example.test>',
	to: "buyer@example.test",
	subject: "Invoice",
	html: '<p>Here is your invoice.</p><img src="cid:invoices-ph-logo" alt="">',
}

test("Resend takes precedence and sends the configured sender with inline logos and PDF bytes", async t => {
	const directory = await mkdtemp(join(tmpdir(), "resend-mail-"))
	t.after(() => rm(directory, { recursive: true }))
	const logoPath = join(directory, "logo.png")
	const logo = Buffer.from("synthetic logo bytes")
	const pdf = Buffer.from("synthetic PDF bytes")
	await writeFile(logoPath, logo)

	const mail = getMailDeliveryConfiguration(environment)
	assert.equal(mail.sender, environment.RESEND_FROM_EMAIL)
	assert.equal(mail.transport, undefined)
	const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.equal(url, "https://api.resend.com/emails")
		assert.equal(options.method, "POST")
		assert.equal(options.headers.Authorization, "Bearer " + environment.RESEND_API_KEY)
		assert.equal(options.redirect, "error")
		assert.deepEqual(JSON.parse(options.body), {
			from: environment.RESEND_FROM_EMAIL,
			to: [message.to],
			subject: message.subject,
			html: message.html,
			attachments: [
				{ filename: "logo.png", content: logo.toString("base64"), content_id: "invoices-ph-logo" },
				{
					filename: "invoice.pdf",
					content: pdf.toString("base64"),
					content_type: "application/pdf",
				},
			],
		})
		return Response.json({ id: "synthetic-provider-id" })
	})

	assert.deepEqual(
		await mail.resend.sendMail({
			...message,
			attachments: [
				{ filename: "logo.png", path: logoPath, cid: "invoices-ph-logo" },
				{ filename: "invoice.pdf", content: pdf, contentType: "application/pdf" },
			],
		}),
		{ messageId: "synthetic-provider-id" }
	)
	assert.equal(fetch.mock.callCount(), 1)
})

test("partial or invalid Resend configuration does not fall back to SMTP", () => {
	assert.throws(
		() => getMailDeliveryConfiguration({ ...environment, RESEND_FROM_EMAIL: " " }),
		/RESEND_API_KEY and RESEND_FROM_EMAIL/
	)
	assert.throws(
		() => getMailDeliveryConfiguration({ ...environment, RESEND_API_KEY: " " }),
		/RESEND_API_KEY and RESEND_FROM_EMAIL/
	)
	assert.throws(
		() =>
			getMailDeliveryConfiguration({ ...environment, RESEND_FROM_EMAIL: "bad\nname@example.test" }),
		/RESEND_FROM_EMAIL/
	)
	const mail = getMailDeliveryConfiguration({
		EMAIL_USER: environment.EMAIL_USER,
		EMAIL_PASS: environment.EMAIL_PASS,
	})
	assert.equal(mail.transport.host, "smtp.gmail.com")
	assert.equal(mail.resend, undefined)
})

test("Resend rejections and missing acceptance identifiers produce one safe failure", async t => {
	const mail = getMailDeliveryConfiguration(environment)
	const fetch = t.mock.method(globalThis, "fetch", async () =>
		Response.json({ message: "vendor diagnostics may contain buyer@example.test" }, { status: 403 })
	)
	await assert.rejects(mail.resend.sendMail(message), { message: "Mail delivery failed" })
	assert.equal(fetch.mock.callCount(), 1)
	fetch.mock.mockImplementation(async () => Response.json({}))
	await assert.rejects(mail.resend.sendMail(message), { message: "Mail delivery failed" })
	assert.equal(fetch.mock.callCount(), 2)
})

test("Better Auth delivers two-factor codes using the configured Resend transport", async t => {
	const setup = {
		...environment,
		BETTER_AUTH_SECRET: "synthetic-auth-test-secret-never-used",
		BETTER_AUTH_TRUSTED_ORIGINS: "http://localhost:3001",
		BETTER_AUTH_URL: "http://localhost:3001",
		DATABASE_URL: "postgres://unused@127.0.0.1:1/no_connection",
		DEPLOYMENT_MODE: "cloud",
		FRONTEND_URL: "http://localhost:3001",
		GOOGLE_OAUTH_ENABLED: "false",
	}
	for (const [key, value] of Object.entries(setup)) {
		const previous = process.env[key]
		process.env[key] = value
		t.after(() => {
			if (previous === undefined) delete process.env[key]
			else process.env[key] = previous
		})
	}
	const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
		const payload = JSON.parse(options.body)
		assert.equal(url, "https://api.resend.com/emails")
		assert.equal(payload.from, environment.RESEND_FROM_EMAIL)
		assert.deepEqual(payload.to, ["owner@example.test"])
		assert.match(payload.subject, /Login Verification Code/)
		assert.match(payload.html, /246810/)
		return Response.json({ id: "synthetic-code-message" })
	})
	const { createAuth } = await import("../dist/config.js")
	const twoFactor = createAuth().options.plugins.find(plugin => plugin.id === "two-factor")
	await twoFactor.options.otpOptions.sendOTP(
		{ user: { email: "owner@example.test", name: "Business Owner" }, otp: "246810" },
		{ body: { purpose: "login" } }
	)
	assert.equal(fetch.mock.callCount(), 1)
})
