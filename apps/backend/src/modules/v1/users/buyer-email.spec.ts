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
		expect(sendMail.mock.calls[0]![0].from).toBe('"Quanby E-Invoicing" <billing@example.com>')
		const logged = error.mock.calls.flat().join(" ")
		expect(logged).not.toContain("buyer@example.com")
		error.mockRestore()
	})
})
