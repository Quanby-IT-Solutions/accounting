import { Injectable } from "@nestjs/common"
import { existsSync, readFileSync } from "node:fs"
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

	readQcasLogo() {
		const candidates = [
			resolve(process.cwd(), "apps/web/public/QAS.jpeg"),
			resolve(process.cwd(), "../../apps/web/public/QAS.jpeg"),
			resolve(process.cwd(), "public/QAS.jpeg"),
		]
		const path = candidates.find(candidate => existsSync(candidate))
		if (!path) return null
		return readFileSync(path)
	}

	private async sendMail(params: {
		to: string
		subject: string
		html: string
		text: string
		errorMessage: string
		fromName?: string
	}) {
		const { to, subject, html, text, errorMessage } = params
		if (!this.mail || !this.transporter) {
			console.error(MAIL_UNAVAILABLE_MESSAGE)
			return { success: false }
		}
		const logo = this.readQcasLogo()
		const mailOptions = {
			from: `"${params.fromName?.trim() || "QCAS"}" <${this.mail.sender}>`,
			to,
			subject,
			html,
			text,
			attachments: logo
				? [
						{
							filename: "qcas-logo.jpg",
							content: logo,
							cid: "qcas-logo",
							contentType: "image/jpeg",
						},
					]
				: [],
		}

		try {
			await this.transporter.sendMail(mailOptions)
			return { success: true }
		} catch (error) {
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
		const message = buildResetPasswordEmailTemplate({
			name,
			initiatedBy,
			frontendUrl: this.getFrontendUrl(),
		})

		return this.sendMail({
			to,
			subject: message.subject,
			html: message.html,
			text: message.text,
			errorMessage: "Failed to send password reset email:",
		})
	}

	async sendForgotPasswordLinkEmail(to: string, name: string, resetUrl: string, expiresAt: Date) {
		const message = buildForgotPasswordLinkEmailTemplate({
			name,
			resetUrl,
			expiresAt,
		})

		return this.sendMail({
			to,
			subject: message.subject,
			html: message.html,
			text: message.text,
			errorMessage: "Failed to send forgot password email:",
		})
	}

	async sendBuyerDocument(params: {
		to: string
		subject: string
		html: string
		text?: string
		fromName?: string
		attachments: { filename: string; content: Buffer; cid?: string; contentType?: string }[]
	}) {
		if (!this.mail || !this.transporter) return { success: false }
		try {
			await this.transporter.sendMail({
				from: `"${params.fromName?.trim() || "QCAS"}" <${this.mail.sender}>`,
				to: params.to,
				subject: params.subject,
				html: params.html,
				text: params.text,
				attachments: params.attachments.map(file => ({
					filename: file.filename,
					content: file.content,
					contentType: file.contentType ?? "application/pdf",
					cid: file.cid,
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
		const message = buildTwoFactorCodeEmailTemplate({
			name,
			code,
			purpose,
		})

		return this.sendMail({
			to,
			subject: message.subject,
			html: message.html,
			text: message.text,
			errorMessage: "Failed to send two-factor email:",
		})
	}
}
