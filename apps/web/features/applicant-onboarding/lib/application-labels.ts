import type { ApplicantDetails, ApplicantStatus } from "@repo/contracts"

export const statusLabel: Record<ApplicantStatus, string> = {
	draft: "Draft",
	submitted: "Pending review",
	changes_requested: "Corrections requested",
	approved: "Approved",
}

export const detailLabels: Record<keyof ApplicantDetails, string> = {
	legalName: "Registered business name",
	tradeName: "Trade name",
	tin: "TIN",
	branchCode: "Branch code",
	rdo: "Revenue District Office",
	address: "Registered address",
	contactName: "Contact person",
	position: "Position",
	phone: "Phone",
	taxpayerSize: "Taxpayer size",
	branchCount: "Number of branches",
	system: "Invoicing system",
	systemVersion: "System name and version",
	notes: "Applicant notes",
	categories: "Business activities",
}

export function detailText(value: ApplicantDetails[keyof ApplicantDetails]) {
	return Array.isArray(value) ? value.join(", ") : (value ?? "")
}
