import type { ApplicantDetails } from "@repo/contracts/applicant-onboarding"

const TAXPAYER_SIZES = ["micro", "small", "medium", "large"] as const

/**
 * Company Profile values an applicant already gave at onboarding, in the form
 * the profile accepts. Anything that is missing or unclear ("Not sure") stays
 * blank, so the setup asks for it instead of guessing.
 */
export function companyDetailsFromApplication(details: ApplicantDetails, email: string) {
	const branchCode = /^\d{5}$/.test(details.branchCode ?? "") ? details.branchCode! : "00000"
	const size = (details.taxpayerSize ?? "").trim().toLowerCase().split(" ")[0]
	return {
		registeredEmail: email.trim(),
		registeredPhone: (details.phone ?? "").trim(),
		// Only a ZIP code that ends the address, optionally followed by the country.
		zipCode:
			/(?:^|[\s,])(\d{4})(?:[\s,]+Philippines)?[\s.]*$/i.exec(details.address ?? "")?.[1] ?? "",
		// BIR branch code 00000 is the head office; every other code is a branch.
		registeringOffice: branchCode === "00000" ? ("head_office" as const) : ("branch" as const),
		vatTaxpayerClassification: TAXPAYER_SIZES.find(value => value === size) ?? "",
	}
}

/** Show a stored nine-digit TIN with its five-digit branch code (000-000-000-00000). */
export function tinWithBranchCode(tin: string, branchCode: string) {
	const base = tin.replaceAll("-", "")
	if (!/^\d{9}$/.test(base) || !/^\d{5}$/.test(branchCode)) return tin
	return `${base.slice(0, 3)}-${base.slice(3, 6)}-${base.slice(6)}-${branchCode}`
}
