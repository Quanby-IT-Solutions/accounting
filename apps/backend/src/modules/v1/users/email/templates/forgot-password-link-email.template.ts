import { buildEmailLayout } from "../layout"

type ForgotPasswordLinkEmailTemplateParams = {
	name: string
	resetUrl: string
	expiresAt: Date
}

export function buildForgotPasswordLinkEmailTemplate(
	params: ForgotPasswordLinkEmailTemplateParams
) {
	const { name, resetUrl, expiresAt } = params
	const until = expiresAt.toLocaleString("en-US", {
		year: "numeric",
		month: "long",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		timeZoneName: "short",
	})
	const message = buildEmailLayout({
		title: "Password reset request",
		subtitle: "QCAS account recovery",
		content: `
			<p>Hello <strong>${name}</strong>,</p>
			<p>We received a request to reset your QCAS password.</p>
			<p class="italic-note">This link is valid until ${until}.</p>
			<div class="card">
				<h3>Security reminder</h3>
				<ul>
					<li>Use this link only if you requested a password reset.</li>
					<li>Ignore this message if you did not request it.</li>
					<li>Never share your password or reset link with anyone.</li>
				</ul>
			</div>
		`,
		notice: "If this was not you, secure your account immediately.",
		primaryActionLabel: "Reset password",
		primaryActionHref: resetUrl,
		secondaryActionLabel: "Contact support",
		secondaryActionHref: "mailto:support@quanbyit.com",
	})
	return { subject: "QCAS - Reset password link", ...message }
}
