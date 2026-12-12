import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"

type ResetPasswordEmailTemplateParams = {
	name: string
	frontendUrl: string
	initiatedBy?: string
	resetAt?: Date
}

export function buildResetPasswordEmailTemplate(params: ResetPasswordEmailTemplateParams): string {
	const { name, frontendUrl, initiatedBy = "System Administrator", resetAt = new Date() } = params
	const initiatedByOwner =
		initiatedBy.toLowerCase() === "you" || initiatedBy.toLowerCase() === "account owner"
	const actionLine = initiatedByOwner
		? "Your password was changed from your account settings."
		: `Your password was reset by ${initiatedBy}.`

	return buildEmailLayout({
		title: `${BRAND_NAME} Password Reset Notification`,
		subtitle: "Account security notice",
		content: `
				<p>Hello <strong>${name}</strong>,</p>
				<p>${actionLine}</p>
				<p class="italic-note">If this reset was unexpected, treat this email as urgent and secure your account immediately.</p>

			<div class="card">
				<h3>Reset details</h3>
				<div class="row"><span class="label">Action: </span><span class="value">Password reset</span></div>
				<div class="row"><span class="label">Date: </span><span class="value">${resetAt.toLocaleString(
					"en-US",
					{
						year: "numeric",
						month: "long",
						day: "numeric",
						hour: "2-digit",
						minute: "2-digit",
						timeZoneName: "short",
					}
				)}</span></div>
					<div class="row"><span class="label">Initiated by: </span><span class="value">${initiatedBy}</span></div>
				</div>

			<div class="card">
				<h3>Security recommendations</h3>
				<ul>
					<li>Sign in and change the password to one only you know.</li>
					<li>Use uppercase, lowercase, numbers, and symbols.</li>
					<li>Contact support immediately if this was not expected.</li>
				</ul>
			</div>
			<p class="italic-note">Security reminder: never share your password with support staff or other users.</p>
		`,
		notice: "If you did not expect this reset, report it immediately.",
		primaryActionLabel: "Sign in",
		primaryActionHref: `${frontendUrl}/login`,
		secondaryActionLabel: "Contact support",
		secondaryActionHref: "mailto:support@quanbyit.com",
	})
}
