import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"

export type TwoFactorEmailPurpose = "login" | "enable" | "disable"

type TwoFactorCodeEmailTemplateParams = {
	name?: string
	code: string
	purpose: TwoFactorEmailPurpose | "applicant-email"
	expiresInMinutes?: number
}

function getMessage(purpose: TwoFactorCodeEmailTemplateParams["purpose"]): {
	title: string
	subtitle: string
	body: string
	actionLabel: string
	notice: string
} {
	if (purpose === "applicant-email") {
		return {
			title: "Verify your email address",
			subtitle: "Finish creating your applicant account",
			body: "Return to your registration page and enter the six-digit code below.",
			actionLabel: "Verify email address",
			notice: "If you did not create an account, you can ignore this message.",
		}
	}

	if (purpose === "enable") {
		return {
			title: `${BRAND_NAME} Two-Factor Authentication Setup`,
			subtitle: "Enable account protection",
			body: `You requested to enable two-factor authentication on your ${BRAND_NAME} account.`,
			actionLabel: "Enable 2FA",
			notice:
				"If you did not request this action, do not share this code and update your account security immediately.",
		}
	}

	if (purpose === "disable") {
		return {
			title: `${BRAND_NAME} Two-Factor Authentication Update`,
			subtitle: "Disable account protection",
			body: `You requested to disable two-factor authentication on your ${BRAND_NAME} account.`,
			actionLabel: "Disable 2FA",
			notice:
				"If you did not request this action, do not share this code and update your account security immediately.",
		}
	}

	return {
		title: `${BRAND_NAME} Login Verification Code`,
		subtitle: "Secure sign-in confirmation",
		body: `Use this verification code to continue signing in to your ${BRAND_NAME} account.`,
		actionLabel: "Sign in",
		notice: "This code is valid for one sign-in attempt and should never be shared.",
	}
}

export function buildTwoFactorCodeEmailTemplate(params: TwoFactorCodeEmailTemplateParams): string {
	const { name, code, purpose, expiresInMinutes = 5 } = params
	const message = getMessage(purpose)

	return buildEmailLayout({
		title: message.title,
		subtitle: message.subtitle,
		content: `
			${name ? `<p>Hello <strong>${name}</strong>,</p>` : ""}
			<p>${message.body}</p>
			<p class="italic-note">For your protection, enter this code only on official ${BRAND_NAME} pages.</p>
			<div class="card">
				<h3>Verification details</h3>
				<div class="row"><span class="label">Action:</span><span class="value">${message.actionLabel}</span></div>
				<div class="row"><span class="label">Code:</span><span class="value" style="letter-spacing:4px;font-size:18px">${code}</span></div>
				<div class="row"><span class="label">Expires in:</span><span class="value">${expiresInMinutes} minutes</span></div>
			</div>
		`,
		notice: message.notice,
	})
}
