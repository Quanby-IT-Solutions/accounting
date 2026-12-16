import { EmailService } from "./email.service"
import { emailLinkUrl } from "./email/link-url"

const sendMail = jest.fn(async (_message: { html: string }) => ({}))
jest.mock("@repo/auth/deployment", () => ({
	getMailDeliveryConfiguration: () => ({ sender: "noreply@example.test", transport: {} }),
	MAIL_UNAVAILABLE_MESSAGE: "unavailable",
}))
jest.mock("nodemailer", () => ({
	__esModule: true,
	default: {
		createTransport: () => ({ sendMail: (message: { html: string }) => sendMail(message) }),
	},
}))

const originalEnvironment = process.env

describe("links in emails", () => {
	afterEach(() => {
		process.env = originalEnvironment
	})

	it.each([
		[
			"the email address setting",
			"https://invoices.ph/",
			"http://localhost:3001",
			"https://invoices.ph",
		],
		[
			"FRONTEND_URL when it is unset",
			undefined,
			"https://app.example.test",
			"https://app.example.test",
		],
		["FRONTEND_URL when it is blank", " ", "https://app.example.test", "https://app.example.test"],
		["the local app when neither is set", undefined, undefined, "http://localhost:3001"],
	])("use %s", (_name, EMAIL_LINK_URL, FRONTEND_URL, expected) => {
		process.env = { ...originalEnvironment, EMAIL_LINK_URL, FRONTEND_URL }
		expect(emailLinkUrl()).toBe(expected)
	})

	it("open the live site from a password reset notice sent by a local backend", async () => {
		process.env = {
			...originalEnvironment,
			EMAIL_LINK_URL: "https://invoices.ph",
			FRONTEND_URL: "http://localhost:3001",
		}
		await new EmailService().sendPasswordResetEmail("owner@example.test", "Owner")
		const { html } = sendMail.mock.calls[0]![0]
		expect(html).toContain('href="https://invoices.ph/login"')
		expect(html).not.toContain("localhost")
	})
})
