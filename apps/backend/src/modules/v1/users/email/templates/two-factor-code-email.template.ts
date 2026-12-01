import { buildEmailLayout } from "../layout"

export type TwoFactorEmailPurpose = "login" | "enable" | "disable"

type TwoFactorCodeEmailTemplateParams = {
	name: string
	code: string
	purpose: TwoFactorEmailPurpose
	expiresInMinutes?: number
}

function getMessage(purpose: TwoFactorEmailPurpose) {
	if (purpose === "enable") {
		return {
			subject: "QCAS - Enable two-factor authentication",
			title: "Two-factor authentication setup",
			subtitle: "Enable account protection",
			body: "You requested to enable two-factor authentication on your QCAS account.",
			actionLabel: "Enable 2FA",
			notice:
				"If you did not request this, do not share this code and review your account security.",
		}
	}
	if (purpose === "disable") {
		return {
			subject: "QCAS - Disable two-factor authentication",
			title: "Two-factor authentication update",
			subtitle: "Disable account protection",
			body: "You requested to disable two-factor authentication on your QCAS account.",
			actionLabel: "Disable 2FA",
			notice:
				"If you did not request this, do not share this code and review your account security.",
		}
	}
	return {
		subject: "QCAS - Login verification code",
		title: "Login verification code",
		subtitle: "Secure sign-in confirmation",
		body: "Use this verification code to continue signing in to QCAS.",
		actionLabel: "Sign in",
		notice: "This code is valid for one sign-in attempt and should never be shared.",
	}
}

export function buildTwoFactorCodeEmailTemplate(params: TwoFactorCodeEmailTemplateParams) {
	const { name, code, purpose, expiresInMinutes = 5 } = params
	const message = getMessage(purpose)
	const email = buildEmailLayout({
		title: message.title,
		subtitle: message.subtitle,
		content: `
			<p>Hello <strong>${name}</strong>,</p>
			<p>${message.body}</p>
			<p class="italic-note">Enter this code only on the official QCAS sign-in page.</p>
			<div class="card">
				<h3>Verification details</h3>
				<div class="row"><span class="label">Action:</span> <span class="value">${message.actionLabel}</span></div>
				<div class="row"><span class="label">Code:</span> <span class="value" style="letter-spacing:4px;font-size:18px">${code}</span></div>
				<div class="row"><span class="label">Expires in:</span> <span class="value">${expiresInMinutes} minutes</span></div>
			</div>
		`,
		notice: message.notice,
	})
	return { subject: message.subject, ...email }
}
