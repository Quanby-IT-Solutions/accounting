/** Canonical company values shared by profile forms and operational guards. */
export type CompanyReadinessProfile = {
	status?: string | null
	tin?: string | null
	businessAddress?: string | null
	zipCode?: string | null
	rdoCode?: string | null
	registeredEmail?: string | null
	registeredPhone?: string | null
	businessTaxRegime?: string | null
	birCertificateOfRegistrationNo?: string | null
	ptuAccreditationNo?: string | null
}

export type CompanyReadinessField = keyof CompanyReadinessProfile
export type CompanyReadinessIssue = { field: CompanyReadinessField; message: string }

const PLACEHOLDER_REFERENCE = /\b(sample|placeholder)\b|do[- ]not[- ]file|not[- ]valid|^tmp-/i

const REQUIRED_FIELDS = [
	["tin", "TIN"],
	["businessAddress", "registered business address"],
	["zipCode", "ZIP code"],
	["rdoCode", "RDO code"],
	["registeredEmail", "registered email address"],
	["registeredPhone", "registered phone number"],
] as const

/** Operational completeness only; this does not certify registration or BIR approval. */
export function getCompanyReadinessIssues(
	profile: CompanyReadinessProfile
): CompanyReadinessIssue[] {
	const issues: CompanyReadinessIssue[] = []
	if (profile.status !== "active") {
		issues.push({ field: "status", message: "Set the company status to Active." })
	}
	if (profile.businessTaxRegime !== "vat" && profile.businessTaxRegime !== "non_vat") {
		issues.push({
			field: "businessTaxRegime",
			message: "Select VAT registered or Non-VAT for Business Tax Registration.",
		})
	}
	for (const [field, label] of REQUIRED_FIELDS) {
		const value = profile[field] ?? ""
		if (!value.trim()) {
			issues.push({ field, message: `Enter your company's ${label}.` })
		} else if (PLACEHOLDER_REFERENCE.test(value)) {
			issues.push({
				field,
				message: `Replace the placeholder ${label} with your company's actual details.`,
			})
		} else if (field === "zipCode" && /^0+$/.test(value)) {
			issues.push({
				field,
				message: "Enter your company's actual ZIP code; it cannot be all zeros.",
			})
		}
	}
	for (const [field, label] of [
		["birCertificateOfRegistrationNo", "COR reference"],
		["ptuAccreditationNo", "PTU number"],
	] as const) {
		if (PLACEHOLDER_REFERENCE.test(profile[field] ?? "")) {
			issues.push({
				field,
				message: `Clear the placeholder ${label}, or replace it with the actual reference if available.`,
			})
		}
	}
	return issues
}
