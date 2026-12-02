import { Injectable } from "@nestjs/common"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import nodemailer from "nodemailer"

import { getMailDeliveryConfiguration, MAIL_UNAVAILABLE_MESSAGE } from "@repo/auth/deployment"

import {
	buildForgotPasswordLinkEmailTemplate,
	buildResetPasswordEmailTemplate,
	buildTwoFactorCodeEmailTemplate,
	type TwoFactorEmailPurpose,
} from "./email"

@Injectable()
export class EmailService {
	private transporter: ReturnType<typeof nodemailer.createTransport> | null
	private mail: ReturnType<typeof getMailDeliveryConfiguration>

	constructor() {
		this.mail = getMailDeliveryConfiguration(process.env)
		this.transporter = this.mail ? nodemailer.createTransport(this.mail.transport) : null
	}

	private getFrontendUrl(): string {
		return process.env.FRONTEND_URL || "http://localhost:3001"
	}

	private getLogoPath(): string {
		if (process.env.LOGO_PATH) {
			return process.env.LOGO_PATH
		}

		const candidates = [
			resolve(process.cwd(), "dist/assets/quanby-e-invoicing-mark.png"),
			resolve(process.cwd(), "src/assets/quanby-e-invoicing-mark.png"),
			resolve(process.cwd(), "apps/backend/dist/assets/quanby-e-invoicing-mark.png"),
			resolve(process.cwd(), "apps/backend/src/assets/quanby-e-invoicing-mark.png"),
			resolve(process.cwd(), "apps/web/public/quanby-e-invoicing-mark.png"),
			resolve(process.cwd(), "../../apps/web/public/quanby-e-invoicing-mark.png"),
		]

		return (
			candidates.find(candidate => existsSync(candidate)) ??
			resolve(process.cwd(), "apps/web/public/quanby-e-invoicing-mark.png")
		)
	}

	private async sendMail(params: {
		to: string
		subject: string
		html: string
		errorMessage: string
	}) {
		const { to, subject, html, errorMessage } = params
		if (!this.mail || !this.transporter) {
			console.error(MAIL_UNAVAILABLE_MESSAGE)
			return { success: false }
		}

		const mailOptions = {
			from: `"Quanby E-Invoicing" <${this.mail.sender}>`,
			to,
			subject,
			html,
			attachments: [
				{
					filename: "quanby-e-invoicing-logo.png",
					path: this.getLogoPath(),
					cid: "quanby-e-invoicing-logo",
				},
			],
		}

		try {
			await this.transporter.sendMail(mailOptions)
			return { success: true }
		} catch {
			console.error(errorMessage, "Mail delivery failed")
			return { success: false }
		}
	}

	/**
	 * Send password reset notification email
	 */
	async sendPasswordResetEmail(
		to: string,
		name: string,
		initiatedBy: string = "System Administrator"
	) {
		const html = buildResetPasswordEmailTemplate({
			name,
			initiatedBy,
			frontendUrl: this.getFrontendUrl(),
		})

		return this.sendMail({
			to,
			subject: "Quanby E-Invoicing - Password Reset Notification",
			html,
			errorMessage: "Failed to send password reset email:",
		})
	}

	async sendForgotPasswordLinkEmail(to: string, name: string, resetUrl: string, expiresAt: Date) {
		const html = buildForgotPasswordLinkEmailTemplate({
			name,
			resetUrl,
			expiresAt,
		})

		return this.sendMail({
			to,
			subject: "Quanby E-Invoicing - Reset Password Link",
			html,
			errorMessage: "Failed to send forgot password email:",
		})
	}

	async sendBuyerDocument(params: {
		to: string
		subject: string
		html: string
		attachments: { filename: string; content: Buffer }[]
	}) {
		if (!this.mail || !this.transporter) return { success: false }
		try {
			await this.transporter.sendMail({
				from: `"Quanby E-Invoicing" <${this.mail.sender}>`,
				to: params.to,
				subject: params.subject,
				html: params.html,
				attachments: params.attachments.map(file => ({
					filename: file.filename,
					content: file.content,
					contentType: "application/pdf",
				})),
			})
			return { success: true }
		} catch {
			console.error("Buyer invoice mail delivery failed")
			return { success: false }
		}
	}

	async sendTwoFactorCodeEmail(
		to: string,
		name: string,
		code: string,
		purpose: TwoFactorEmailPurpose = "login"
	) {
		const html = buildTwoFactorCodeEmailTemplate({
			name,
			code,
			purpose,
		})

		const subjectMap: Record<TwoFactorEmailPurpose, string> = {
			login: "Quanby E-Invoicing - Login Verification Code",
			enable: "Quanby E-Invoicing - Enable Two-Factor Authentication",
			disable: "Quanby E-Invoicing - Disable Two-Factor Authentication",
		}

		return this.sendMail({
			to,
			subject: subjectMap[purpose],
			html,
			errorMessage: "Failed to send two-factor email:",
		})
	}
}
