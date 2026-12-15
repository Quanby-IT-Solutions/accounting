import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"

type AccountDeletionRequestedEmailTemplateParams = {
	administratorName: string
	userName: string
}

export function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;")
}

/** ACC-5B: tells a company administrator that a user closed their own login. */
export function buildAccountDeletionRequestedEmailTemplate(
	params: AccountDeletionRequestedEmailTemplateParams
): string {
	const administratorName = escapeHtml(params.administratorName)
	const userName = escapeHtml(params.userName)

	return buildEmailLayout({
		title: `${BRAND_NAME} account deletion request`,
		subtitle: "User management",
		content: `
			<p>Hello <strong>${administratorName}</strong>,</p>
			<p><strong>${userName}</strong> asked to delete their ${BRAND_NAME} account. Their login is now suspended and every session was signed out.</p>
			<div class="card">
				<h3>What was kept</h3>
				<ul>
					<li>Invoices, credit memos and every other record this user created stay in your company, as BIR rules require.</li>
					<li>The user's name and email stay on those records.</li>
					<li>An administrator can reactivate the account from User Management.</li>
				</ul>
			</div>
		`,
		notice: "If you did not expect this, check User Management and the security report.",
	})
}
