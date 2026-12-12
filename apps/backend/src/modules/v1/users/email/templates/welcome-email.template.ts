import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"

type WelcomeEmailTemplateParams = {
	name: string
	email: string
	temporaryPassword: string
	frontendUrl: string
}

export function buildWelcomeEmailTemplate(params: WelcomeEmailTemplateParams): string {
	const { name, email, temporaryPassword, frontendUrl } = params

	return buildEmailLayout({
		title: `Welcome to ${BRAND_NAME}`,
		subtitle: "Your account is ready",
		content: `
			<p>Hello <strong>${name}</strong>,</p>
			<p>Welcome to ${BRAND_NAME}. Your account has been created successfully. Please use the following credentials to sign in:</p>
			<p class="italic-note">Please keep this message private and update your password after your first login.</p>

			<div class="card">
				<h3>Login credentials</h3>
				<div class="row"><span class="label">Email: </span><span class="value">${email}</span></div>
				<div class="row"><span class="label">Password: </span><span class="value">${temporaryPassword}</span></div>
			</div>

			<div class="card">
				<h3>Next steps</h3>
				<ul>
					<li>Sign in and change your password immediately.</li>
					<li>Use 12–128 characters with uppercase and lowercase letters, a number and a special character.</li>
					<li>Do not share credentials with anyone.</li>
				</ul>
			</div>
			<p class="italic-note">“A secure account is the first step to secure operations.”</p>
		`,
		primaryActionLabel: "Login here",
		primaryActionHref: `${frontendUrl}/login`,
	})
}
