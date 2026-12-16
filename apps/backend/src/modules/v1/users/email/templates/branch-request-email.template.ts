import {
	BRANCH_DETAIL_LABELS,
	BRANCH_DOCUMENT_LABELS,
	type BranchRequest,
} from "@repo/contracts/branch-requests"

import { buildEmailLayout } from "../layout"
import { escapeHtml } from "./account-deletion-requested-email.template"

const itemLabels = { ...BRANCH_DETAIL_LABELS, ...BRANCH_DOCUMENT_LABELS }

/** Tells a client that their branch request was approved or needs corrections. */
export function buildBranchRequestEmailTemplate({
	request,
	frontendUrl,
}: {
	request: BranchRequest
	frontendUrl: string
}): string {
	const branches = `${frontendUrl.replace(/\/+$/, "")}/settings/branches`
	const branch = `<strong>${escapeHtml(`${request.details.name} (${request.details.code})`)}</strong>`
	const greeting = `<p>Hello <strong>${escapeHtml(request.requestedBy.name)}</strong>,</p>`
	if (request.status === "approved") {
		const isNew = request.type === "new"
		return buildEmailLayout({
			title: isNew ? "Your new branch is approved" : "Your branch changes are approved",
			subtitle: escapeHtml(request.companyName),
			content: `
				${greeting}
				<p>${
					isNew
						? `We approved ${branch}. Before it can issue invoices, set up its invoice numbers.`
						: `We approved the changes to ${branch}. New invoices from this branch now use the updated details.`
				}</p>
				${
					isNew
						? `<div class="card"><h3>Next steps</h3><ul>
					<li>Open Branch &amp; Numbering and choose Manage series for this branch.</li>
					<li>Enter the number range for each type of invoice it will issue.</li>
				</ul></div>`
						: ""
				}
			`,
			primaryActionLabel: isNew ? "Set up invoice numbers" : "View your branches",
			primaryActionHref: branches,
		})
	}
	const items = request.corrections
		.map(
			({ item, remark }) =>
				`<li><strong>${escapeHtml(itemLabels[item])}</strong>${remark ? `: ${escapeHtml(remark)}` : ""}</li>`
		)
		.join("")
	const note = request.reviewNote ? escapeHtml(request.reviewNote).replace(/\r?\n/g, "<br>") : ""
	return buildEmailLayout({
		title: "Your branch request needs a few corrections",
		subtitle: "Update it and send it again",
		content: `
			${greeting}
			<p>We reviewed your request for ${branch}. Please correct the following, then send it again.</p>
			<div class="card">
				<h3>What to correct</h3>
				${items ? `<ul>${items}</ul>` : ""}
				${note ? `<p>${note}</p>` : ""}
			</div>
			<p>Your other details and documents are saved, so you don’t need to start over.</p>
		`,
		primaryActionLabel: "Update your request",
		primaryActionHref: branches,
	})
}
