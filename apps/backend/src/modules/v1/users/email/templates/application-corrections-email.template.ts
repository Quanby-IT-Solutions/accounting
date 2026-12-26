import type { ApplicantCorrection } from "@repo/contracts/applicant-onboarding"
import { BRAND_NAME } from "@repo/contracts/product-identity"

import { buildEmailLayout } from "../layout"
import { escapeHtml } from "./account-deletion-requested-email.template"

/** The words the applicant sees on the application form. */
const itemLabels: Record<ApplicantCorrection["item"], string> = {
	"legalName": "Registered business name",
	"tradeName": "Trade name",
	"tin": "TIN",
	"branchCode": "Branch code",
	"rdo": "RDO (Revenue District Office)",
	"address": "Registered address",
	"contactName": "Contact person",
	"position": "Position",
	"phone": "Mobile or phone",
	"taxpayerSize": "Taxpayer size",
	"physicalStore": "Physical store",
	"onlineStore": "Online store",
	"branchCount": "Number of branches",
	"system": "Invoicing system",
	"systemVersion": "System name and version",
	"notes": "Anything we should know?",
	"categories": "Which of these apply to your business?",
	"bir-registration": "BIR Certificate of Registration (BIR Form 2303)",
	"representative-id": "Valid government ID of the authorized representative",
	"business-registration": "SEC, DTI or CDA registration",
	"business-permit": "Mayor's or business permit (current year)",
	"system-details": "System details",
	"cas-permit": "CAS permit",
	"representative-authority": "Representative authority",
	"provider-certification": "Provider certification",
	"sample-invoice": "Sample invoice",
}

type ApplicationCorrectionsEmailTemplateParams = {
	name: string
	businessName: string
	corrections: ApplicantCorrection[]
	note: string | null
	frontendUrl: string
}

/** Tells an applicant what to correct before they submit their application again. */
export function buildApplicationCorrectionsEmailTemplate(
	params: ApplicationCorrectionsEmailTemplateParams
): string {
	const items = params.corrections
		.map(({ item, remark }) => {
			const label = `<strong>${escapeHtml(itemLabels[item])}</strong>`
			return `<li>${label}${remark ? `: ${escapeHtml(remark)}` : ""}</li>`
		})
		.join("")
	const note = params.note ? escapeHtml(params.note).replace(/\r?\n/g, "<br>") : ""

	return buildEmailLayout({
		title: "Your application needs a few corrections",
		subtitle: "Update it and submit it again",
		content: `
			<p>Hello <strong>${escapeHtml(params.name)}</strong>,</p>
			<p>We reviewed the ${BRAND_NAME} application for <strong>${escapeHtml(params.businessName)}</strong>. Please correct the following, then submit it again.</p>
			<div class="card">
				<h3>What to correct</h3>
				${items ? `<ul>${items}</ul>` : ""}
				${note ? `<p>${note}</p>` : ""}
			</div>
			<p>Your other details and documents are saved, so you don’t need to start over.</p>
		`,
		primaryActionLabel: "Update your application",
		primaryActionHref: `${params.frontendUrl.replace(/\/+$/, "")}/onboarding`,
	})
}
