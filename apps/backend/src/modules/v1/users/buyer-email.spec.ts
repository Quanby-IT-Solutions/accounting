import { PRODUCT_IDENTITY, PRODUCT_NAME } from "@repo/contracts/product-identity"

import { EmailService } from "./email.service"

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
		expect(result).toEqual({ success: true })
		expect(sendMail).toHaveBeenCalledTimes(1)
		expect(sendMail.mock.calls[0]![0].from).toBe(`"${PRODUCT_NAME}" <billing@example.com>`)
		expect(sendMail.mock.calls[0]![0].subject).toBe("Invoice 000001")
		expect(sendMail.mock.calls[0]![0].html).toContain("<p>Invoice attached</p>")
		expect(sendMail.mock.calls[0]![0].html).toContain(PRODUCT_IDENTITY)
		const logged = error.mock.calls.flat().join(" ")
		expect(logged).not.toContain("buyer@example.com")
		error.mockRestore()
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
			expect(message.from).toBe(`"${PRODUCT_NAME}" <billing@example.com>`)
			expect(message.subject.startsWith(`${PRODUCT_NAME} - `)).toBe(true)
			expect(message.html).toContain(PRODUCT_IDENTITY)
			expect(message.html.split(PRODUCT_IDENTITY)).toHaveLength(2)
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
			expect(message.from).toBe(`"${PRODUCT_NAME}" <billing@example.com>`)
			expect(message.html).toContain(PRODUCT_IDENTITY)
		}
	)
})
