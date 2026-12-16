import { Injectable } from "@nestjs/common"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import nodemailer from "nodemailer"

import { getMailDeliveryConfiguration, MAIL_UNAVAILABLE_MESSAGE } from "@repo/auth/deployment"
import { BRAND_IDENTITY, BRAND_NAME } from "@repo/contracts/product-identity"

import {
	buildForgotPasswordLinkEmailTemplate,
	buildResetPasswordEmailTemplate,
	buildTwoFactorCodeEmailTemplate,
	EMAIL_THEME,
	type TwoFactorEmailPurpose,
} from "./email"

export type BuyerDocumentSendResult =
	| { success: true; messageId: string | null; errorCategory: null }
	| { success: false; messageId: null; errorCategory: "configuration" | "transport" }

@Injectable()
export class EmailService {
	private readonly transporter
	private readonly mail

	constructor() {
		this.mail = getMailDeliveryConfiguration(process.env)
		this.transporter =
			this.mail?.resend ??
			(this.mail?.transport ? nodemailer.createTransport(this.mail.transport) : null)
	}

	// Same rule as email/link-url.ts; packages/auth loads this file with a fixed import list.
	private getEmailLinkUrl(): string {
		const configured = process.env.EMAIL_LINK_URL?.trim() || process.env.FRONTEND_URL?.trim()
		return (configured || "http://localhost:3001").replace(/\/+$/, "")
	}

	private getLogoPath(): string {
		if (process.env.LOGO_PATH) {
			return process.env.LOGO_PATH
		}

		const candidates = [
			resolve(process.cwd(), "dist/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "src/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/backend/dist/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/backend/src/assets/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "apps/web/public/brand/invoices-ph-horizontal-email.png"),
			resolve(process.cwd(), "public/brand/invoices-ph-horizontal-email.png"),
		]

		return candidates.find(candidate => existsSync(candidate)) ?? candidates[0]!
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
			from: this.mail.resend ? this.mail.sender : `"${BRAND_NAME}" <${this.mail.sender}>`,
			to,
			subject,
			html,
			attachments: [
				{
					filename: "invoices-ph-logo.png",
					path: this.getLogoPath(),
					cid: "invoices-ph-logo",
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
			frontendUrl: this.getEmailLinkUrl(),
		})

		return this.sendMail({
			to,
			subject: `${BRAND_NAME} - Password Reset Notification`,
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
			subject: `${BRAND_NAME} - Reset Password Link`,
			html,
			errorMessage: "Failed to send forgot password email:",
		})
	}

	/**
	 * ACC-5B: tell a company administrator that a user closed their own login.
	 * The caller builds the body (`account-deletion-requested-email.template.ts`).
	 */
	async sendAccountDeletionRequestedEmail(to: string, html: string) {
		return this.sendMail({
			to,
			subject: `${BRAND_NAME} - Account Deletion Request`,
			html,
			errorMessage: "Failed to send account deletion email:",
		})
	}

	/** The caller builds the body (`application-approved-email.template.ts`). */
	async sendApplicationApprovedEmail(to: string, html: string) {
		return this.sendMail({
			to,
			subject: `${BRAND_NAME} - Your application is approved`,
			html,
			errorMessage: "Failed to send application approved email:",
		})
	}

	/** The caller builds the body (`application-corrections-email.template.ts`). */
	async sendApplicationCorrectionsEmail(to: string, html: string) {
		return this.sendMail({
			to,
			subject: `${BRAND_NAME} - Your application needs corrections`,
			html,
			errorMessage: "Failed to send application corrections email:",
		})
	}

	/** The caller builds the body (`branch-request-email.template.ts`). */
	async sendBranchRequestEmail(to: string, subject: string, html: string) {
		return this.sendMail({
			to,
			subject: `${BRAND_NAME} - ${subject}`,
			html,
			errorMessage: "Failed to send branch request email:",
		})
	}

	async sendBuyerDocument(params: {
		to: string
		subject: string
		html: string
		attachments: { filename: string; content: Buffer }[]
	}): Promise<BuyerDocumentSendResult> {
		if (!this.mail || !this.transporter)
			return { success: false, messageId: null, errorCategory: "configuration" }
		try {
			const info = await this.transporter.sendMail({
				from: this.mail.resend ? this.mail.sender : `"${BRAND_NAME}" <${this.mail.sender}>`,
				to: params.to,
				subject: params.subject,
				html: `${params.html}<div style="margin-top:24px;padding-top:16px;border-top:1px solid ${EMAIL_THEME.border};color:${EMAIL_THEME.mutedForeground};font:12px ${EMAIL_THEME.font}">${BRAND_IDENTITY}</div>`,
				attachments: params.attachments.map(file => ({
					filename: file.filename,
					content: file.content,
					contentType: "application/pdf",
				})),
			})
			if (Array.isArray(info?.accepted) && info.accepted.length === 0)
				return { success: false, messageId: null, errorCategory: "transport" }
			const messageId =
				typeof info?.messageId === "string" && /^[\x21-\x7e]{1,512}$/.test(info.messageId)
					? info.messageId
					: null
			return { success: true, messageId, errorCategory: null }
		} catch {
			// Transport diagnostics can contain credentials or recipient data; expose only a safe category.
			return { success: false, messageId: null, errorCategory: "transport" }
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
			login: `${BRAND_NAME} - Login Verification Code`,
			enable: `${BRAND_NAME} - Enable Two-Factor Authentication`,
			disable: `${BRAND_NAME} - Disable Two-Factor Authentication`,
		}

		return this.sendMail({
			to,
			subject: subjectMap[purpose],
			html,
			errorMessage: "Failed to send two-factor email:",
		})
	}
}
