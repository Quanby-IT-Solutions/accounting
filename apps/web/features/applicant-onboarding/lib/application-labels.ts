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
	physicalStore: "Physical store",
	onlineStore: "Online store",
	branchCount: "Number of branches",
	system: "Invoicing system",
	systemVersion: "System name and version",
	notes: "Applicant notes",
	categories: "Business activities",
}

export const applicantStoreFields = ["physicalStore", "onlineStore"] as const

export function applicantStoreSelection(details: ApplicantDetails) {
	return { physicalStore: details.physicalStore ?? true, onlineStore: details.onlineStore ?? false }
}

export function detailText(value: ApplicantDetails[keyof ApplicantDetails]) {
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return Array.isArray(value) ? value.join(", ") : (value ?? "")
}
