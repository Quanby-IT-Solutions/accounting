import { existsSync } from "node:fs"

import { EmailService } from "./email.service"

const BRAND_NAME = "invoices.ph"
const BRAND_IDENTITY = "invoices.ph — Version 1"

const sendMail = jest.fn().mockResolvedValue({ messageId: "test" })

jest.mock("nodemailer", () => ({
	__esModule: true,
	default: { createTransport: () => ({ sendMail }) },
}))

jest.mock("@repo/auth/deployment", () => ({
	getMailDeliveryConfiguration: () => ({
		sender: "billing@example.com",
		transport: { host: "mail.example.test" },
	}),
	MAIL_UNAVAILABLE_MESSAGE: "Mail is not configured",
}))

describe("buyer invoice email", () => {
	it("sends through the mocked mailer and does not log the buyer address", async () => {
		const error = jest.spyOn(console, "error").mockImplementation(() => undefined)
		sendMail.mockClear()
		const result = await new EmailService().sendBuyerDocument({
			to: "buyer@example.com",
			subject: "Invoice 000001",
			html: "<p>Invoice attached</p>",
			attachments: [{ filename: "invoice-000001.pdf", content: Buffer.from("pdf") }],
		})
		expect(result).toEqual({ success: true, messageId: "test", errorCategory: null })
		expect(sendMail).toHaveBeenCalledTimes(1)
		expect(sendMail.mock.calls[0]![0].from).toBe(`"${BRAND_NAME}" <billing@example.com>`)
		expect(sendMail.mock.calls[0]![0].subject).toBe("Invoice 000001")
		expect(sendMail.mock.calls[0]![0].html).toContain("<p>Invoice attached</p>")
		expect(sendMail.mock.calls[0]![0].html).toContain(BRAND_IDENTITY)
		const logged = error.mock.calls.flat().join(" ")
		expect(logged).not.toContain("buyer@example.com")
		error.mockRestore()
	})
	it("categorizes unconfigured delivery without creating a real send", async () => {
		const service = new EmailService()
		Object.defineProperty(service, "transporter", { value: null })
		await expect(
			service.sendBuyerDocument({
				to: "buyer@example.test",
				subject: "Invoice 1",
				html: "Invoice",
				attachments: [],
			})
		).resolves.toEqual({ success: false, messageId: null, errorCategory: "configuration" })
	})

	it("never exposes transport credentials, response text, or recipient details on failure", async () => {
		const error = jest.spyOn(console, "error").mockImplementation(() => undefined)
		sendMail.mockRejectedValueOnce(
			new Error("SMTP password=private transportsecret buyer@example.test")
		)
		const result = await new EmailService().sendBuyerDocument({
			to: "buyer@example.test",
			subject: "Invoice 1",
			html: "Invoice",
			attachments: [],
		})
		expect(result).toEqual({ success: false, messageId: null, errorCategory: "transport" })
		expect(error).not.toHaveBeenCalled()
		error.mockRestore()
	})

	it("does not call a rejected SMTP message sent and rejects unsafe message identifiers", async () => {
		sendMail.mockResolvedValueOnce({
			accepted: [],
			rejected: ["buyer@example.test"],
			messageId: "not-accepted",
		})
		const params = {
			to: "buyer@example.test",
			subject: "Invoice 1",
			html: "Invoice",
			attachments: [],
		}
		await expect(new EmailService().sendBuyerDocument(params)).resolves.toEqual({
			success: false,
			messageId: null,
			errorCategory: "transport",
		})
		sendMail.mockResolvedValueOnce({
			accepted: ["buyer@example.test"],
			messageId: "unsafe\nidentifier",
		})
		await expect(new EmailService().sendBuyerDocument(params)).resolves.toEqual({
			success: true,
			messageId: null,
			errorCategory: null,
		})
	})
})

describe("current security email identity", () => {
	it.each(["login", "enable", "disable"] as const)(
		"uses the shared identity footer for %s verification",
		async purpose => {
			sendMail.mockClear()
			await new EmailService().sendTwoFactorCodeEmail(
				"security@example.test",
				"Test User",
				"123456",
				purpose
			)
			const message = sendMail.mock.calls[0]![0]
			expect(message.from).toBe(`"${BRAND_NAME}" <billing@example.com>`)
			expect(message.subject.startsWith(`${BRAND_NAME} - `)).toBe(true)
			expect(message.html.split(BRAND_IDENTITY)).toHaveLength(2)
			expect(message.html).toContain('src="cid:invoices-ph-logo"')
			expect(message.attachments).toEqual([
				{
					filename: "invoices-ph-logo.png",
					path: expect.stringMatching(/invoices-ph-horizontal-email\.png$/),
					cid: "invoices-ph-logo",
				},
			])
			expect(existsSync(message.attachments[0].path)).toBe(true)
		}
	)

	it.each(["reset", "forgot"] as const)(
		"uses the shared identity footer for %s password mail",
		async kind => {
			sendMail.mockClear()
			const service = new EmailService()
			if (kind === "reset")
				await service.sendPasswordResetEmail("security@example.test", "Test User")
			else
				await service.sendForgotPasswordLinkEmail(
					"security@example.test",
					"Test User",
					"https://example.test/reset",
					new Date("2026-12-03T00:00:00Z")
				)
			const message = sendMail.mock.calls[0]![0]
			expect(message.from).toBe(`"${BRAND_NAME}" <billing@example.com>`)
			expect(message.html).toContain(BRAND_IDENTITY)
		}
	)
})
