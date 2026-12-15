import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"
import { escapeHtml } from "./account-deletion-requested-email.template"

type ApplicationApprovedEmailTemplateParams = {
	name: string
	businessName: string
	frontendUrl: string
}

/** Tells an applicant that their onboarding application was approved. */
export function buildApplicationApprovedEmailTemplate(
	params: ApplicationApprovedEmailTemplateParams
): string {
	const name = escapeHtml(params.name)
	const businessName = escapeHtml(params.businessName)

	return buildEmailLayout({
		title: "Congratulations, you’re approved!",
		subtitle: "Your accounting workspace is ready",
		content: `
			<p>Hello <strong>${name}</strong>,</p>
			<p>We approved the ${BRAND_NAME} application for <strong>${businessName}</strong>. You can now open your accounting workspace.</p>
			<div class="card">
				<h3>Next steps</h3>
				<ul>
					<li>Sign in with the same account you used to apply.</li>
					<li>Complete your company setup.</li>
					<li>Create and send your first invoice.</li>
				</ul>
			</div>
		`,
		primaryActionLabel: "Open your workspace",
		primaryActionHref: `${params.frontendUrl.replace(/\/+$/, "")}/dashboard`,
	})
}
