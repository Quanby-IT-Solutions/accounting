import nodemailer from "nodemailer"
import { Injectable } from "@nestjs/common"
import { existsSync } from "node:fs"
import { resolve } from "node:path"

import {
	buildForgotPasswordLinkEmailTemplate,
	buildResetPasswordEmailTemplate,
	buildTwoFactorCodeEmailTemplate,
	buildWelcomeEmailTemplate,
	type TwoFactorEmailPurpose,
} from "./email"

@Injectable()
export class EmailService {
	private transporter: nodemailer.Transporter

	constructor() {
		this.transporter = nodemailer.createTransport({
			service: "Gmail",
			host: "smtp.gmail.com",
			secure: true,
			auth: {
				user: process.env.EMAIL_USER || "software@quanbyit.com",
				pass: process.env.EMAIL_PASS || "mwoc nbgx icmd ttds",
			},
		})
	}

	private getFrontendUrl(): string {
		return process.env.FRONTEND_URL || "http://localhost:3001"
	}

	private getLogoPath(): string {
		if (process.env.LOGO_PATH) {
			return process.env.LOGO_PATH
		}

		const candidates = [
			resolve(process.cwd(), "apps/web/public/pcic.png"),
			resolve(process.cwd(), "../../apps/web/public/pcic.png"),
		]

		return candidates.find(candidate => existsSync(candidate)) ?? resolve(process.cwd(), "apps/web/public/pcic.png")
	}

	private async sendMail(params: {
		to: string
		subject: string
		html: string
		errorMessage: string
	}) {
		const { to, subject, html, errorMessage } = params

		const mailOptions = {
			from: `"PCIC PSMS" <${process.env.EMAIL_USER || "software@quanbyit.com"}>`,
			to,
			subject,
			html,
			attachments: [
				{
					filename: "pcic-logo.png",
					path: this.getLogoPath(),
					cid: "pcic-logo",
				},
			],
		}

		try {
			await this.transporter.sendMail(mailOptions)
			return { success: true }
		} catch (error) {
			console.error(errorMessage, error)
			return { success: false, error }
		}
	}

	/**
	 * Send welcome email to new user
	 */
	async sendWelcomeEmail(to: string, name: string, temporaryPassword: string) {
		const html = buildWelcomeEmailTemplate({
			name,
			email: to,
			temporaryPassword,
			frontendUrl: this.getFrontendUrl(),
		})

		return this.sendMail({
			to,
			subject: "Welcome to PCIC PSMS - Your Account is Ready",
			html,
			errorMessage: "Failed to send welcome email:",
		})
	}

	/**
	 * Send password reset notification email
	 */
	async sendPasswordResetEmail(to: string, name: string, initiatedBy: string = "System Administrator") {
		const html = buildResetPasswordEmailTemplate({
			name,
			initiatedBy,
			frontendUrl: this.getFrontendUrl(),
		})

		return this.sendMail({
			to,
			subject: "PCIC PSMS - Password Reset Notification",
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
			subject: "PCIC PSMS - Reset Password Link",
			html,
			errorMessage: "Failed to send forgot password email:",
		})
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
			login: "PCIC PSMS - Login Verification Code",
			enable: "PCIC PSMS - Enable Two-Factor Authentication",
			disable: "PCIC PSMS - Disable Two-Factor Authentication",
		}

		return this.sendMail({
			to,
			subject: subjectMap[purpose],
			html,
			errorMessage: "Failed to send two-factor email:",
		})
	}
}
