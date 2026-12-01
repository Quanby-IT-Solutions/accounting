import { EmailService } from "./email.service"
import { buildForgotPasswordLinkEmailTemplate } from "./email/templates/forgot-password-link-email.template"
import { buildInvoiceDeliveryEmail } from "./email/templates/invoice-delivery-email.template"
import { buildPaymentReceiptEmail } from "./email/templates/payment-receipt-email.template"
import { buildResetPasswordEmailTemplate } from "./email/templates/reset-password-email.template"
import { buildTwoFactorCodeEmailTemplate } from "./email/templates/two-factor-code-email.template"
import { buildWelcomeEmailTemplate } from "./email/templates/welcome-email.template"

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
		expect(sendMail.mock.calls[0][0].from).toContain("QCAS")
		expect(sendMail.mock.calls[0][0].from).not.toContain("BCS")
		const logged = error.mock.calls.flat().join(" ")
		expect(logged).not.toContain("buyer@example.com")
		error.mockRestore()
	})

	it("builds a QCAS invoice email and does not use BCS branding", () => {
		const message = buildInvoiceDeliveryEmail({
			customerName: "Dela Cruz General Merchandise",
			sellerName: "Quanby Solutions Inc.",
			sellerAddress: "Makati City",
			sellerEmail: "billing@quanby.example",
			sellerPhone: "+63 2 8000 0000",
			invoiceNo: "SI-000128",
			invoiceDate: "2026-12-01",
			dueDate: "2026-12-31",
			totalAmountDue: "18450.00",
			status: "posted",
			viewUrl: "https://app.example/i/sample-token",
			downloadUrl: "https://app.example/i/sample-token?download=1",
			logoSrc: "cid:qcas-logo",
		})
		expect(message.subject).toBe("Invoice SI-000128 from Quanby Solutions Inc.")
		expect(message.html).toContain("Dela Cruz General Merchandise")
		expect(message.html).toContain("Quanby Computerized Accounting System")
		expect(message.html).toContain("Quanby Solutions Inc.")
		expect(message.html).toContain("#214984")
		expect(message.html).not.toContain("BCS")
		expect(message.html).not.toContain("Quanby IT")
		expect(message.text).toContain("https://app.example/i/sample-token")
		expect(message.text).not.toContain("BCS")
	})

	it("builds every other system email as QCAS", () => {
		const messages = [
			buildResetPasswordEmailTemplate({
				name: "Ana Dela Cruz",
				frontendUrl: "https://app.example",
			}),
			buildForgotPasswordLinkEmailTemplate({
				name: "Ana Dela Cruz",
				resetUrl: "https://app.example/reset",
				expiresAt: new Date("2026-12-02T00:00:00Z"),
			}),
			buildTwoFactorCodeEmailTemplate({ name: "Ana Dela Cruz", code: "482193", purpose: "login" }),
			buildTwoFactorCodeEmailTemplate({ name: "Ana Dela Cruz", code: "482193", purpose: "enable" }),
			buildTwoFactorCodeEmailTemplate({
				name: "Ana Dela Cruz",
				code: "482193",
				purpose: "disable",
			}),
			buildWelcomeEmailTemplate({
				name: "Ana Dela Cruz",
				email: "ana@example.com",
				temporaryPassword: "Temp-pass-123",
				frontendUrl: "https://app.example",
			}),
			buildPaymentReceiptEmail({
				customerName: "Dela Cruz General Merchandise",
				sellerName: "Quanby Solutions Inc.",
				receiptNo: "OR-000044",
				amount: "5000",
				invoiceReference: "SI-000128",
			}),
		]
		for (const message of messages) {
			expect(message.subject.includes("BCS")).toBe(false)
			expect(message.html).toContain("Sent via QCAS by Quanby Solutions Inc.")
			expect(message.html).toContain("cid:qcas-logo")
			expect(message.html).not.toContain("BCS")
			expect(message.html).not.toContain("HSI")
			expect(message.html).not.toContain("Quanby IT")
			expect(message.text).not.toContain("BCS")
		}
		expect(messages[6]?.fromName).toBe("Quanby Solutions Inc. via QCAS")
	})
})
