import { BadRequestException } from "@nestjs/common"

const REQUIRED_COMPANY_FIELDS = [
	["legalName", "Registered Name"],
	["tradeName", "Trade Name"],
	["tin", "TIN"],
	["branchCode", "Branch Code"],
	["rdoCode", "RDO Code"],
	["birCertificateOfRegistrationNo", "BIR COR No."],
	["ptuAccreditationNo", "PTU / Accreditation No."],
	["businessAddress", "Registered Address"],
	["zipCode", "ZIP Code"],
	["registeredEmail", "Registered Email"],
	["registeredPhone", "Registered Phone"],
	["issuingScope", "Issuing Scope"],
	["dtiPsicDescriptor", "DTI/PSIC Business Descriptor"],
] as const

function textValue(draft: Readonly<Record<string, unknown>>, key: string) {
	return typeof draft[key] === "string" ? draft[key].trim() : ""
}

/** Validate an explicit Company Profile save. Skipping setup never calls this function. */
export function validateCompanyProfileDraft(value: unknown): void {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new BadRequestException("Company Profile details are required.")
	}
	const draft = value as Readonly<Record<string, unknown>>
	for (const [key, label] of REQUIRED_COMPANY_FIELDS) {
		if (!textValue(draft, key)) throw new BadRequestException(`${label} is required.`)
	}

	if (!/^\d{3}-\d{3}-\d{3}(?:-\d{3})?$/.test(textValue(draft, "tin"))) {
		throw new BadRequestException("TIN must be in the format 000-000-000 or 000-000-000-000.")
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textValue(draft, "registeredEmail"))) {
		throw new BadRequestException("Enter a valid Registered Email address.")
	}

	const scope = textValue(draft, "issuingScope")
		.toLowerCase()
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ")
	if (
		![
			"goods",
			"goods only",
			"service",
			"services",
			"service only",
			"services only",
			"goods and services",
		].includes(scope)
	) {
		throw new BadRequestException("Choose Goods, Service, or Goods and Services for Issuing Scope.")
	}

	const regime = textValue(draft, "businessTaxRegime").toLowerCase()
	if (
		!["vat", "vat_registered", "vat registered", "non_vat", "non-vat", "non vat"].includes(regime)
	) {
		throw new BadRequestException(
			"Choose VAT registered or Non-VAT before saving the company profile."
		)
	}
	if (
		!["micro", "small", "medium", "large"].includes(
			textValue(draft, "vatTaxpayerClassification").toLowerCase()
		)
	) {
		throw new BadRequestException(
			"Choose a Taxpayer Size Classification: micro, small, medium, or large."
		)
	}

	const relief = textValue(draft, "taxRelief").toLowerCase()
	if (relief !== "yes" && relief !== "no") {
		throw new BadRequestException("Choose Yes or No for Availing of Tax Relief.")
	}
	if (relief === "yes" && !textValue(draft, "taxReliefDetails")) {
		throw new BadRequestException(
			"Tax Relief Details / Legal Basis is required when availing of tax relief."
		)
	}
}
