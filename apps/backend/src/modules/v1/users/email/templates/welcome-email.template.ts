import { buildEmailLayout } from "../layout"

type WelcomeEmailTemplateParams = {
	name: string
	email: string
	temporaryPassword: string
	frontendUrl: string
}

export function buildWelcomeEmailTemplate(params: WelcomeEmailTemplateParams) {
	const { name, email, temporaryPassword, frontendUrl } = params
	const message = buildEmailLayout({
		title: "Welcome to QCAS",
		subtitle: "Quanby Computerized Accounting System",
		content: `
			<p>Hello <strong>${name}</strong>,</p>
			<p>Welcome to QCAS. Your account has been created. Use these credentials to sign in:</p>
			<p class="italic-note">Keep this message private and change your password after the first login.</p>
			<div class="card">
				<h3>Login credentials</h3>
				<div class="row"><span class="label">Email: </span><span class="value">${email}</span></div>
				<div class="row"><span class="label">Password: </span><span class="value">${temporaryPassword}</span></div>
			</div>
			<div class="card">
				<h3>Next steps</h3>
				<ul>
					<li>Sign in and change your password immediately.</li>
					<li>Use 12–128 characters with uppercase and lowercase letters, a number, and a special character.</li>
					<li>Do not share credentials with anyone.</li>
				</ul>
			</div>
		`,
		primaryActionLabel: "Sign in",
		primaryActionHref: `${frontendUrl}/login`,
	})
	return { subject: "Welcome to QCAS", ...message }
}
