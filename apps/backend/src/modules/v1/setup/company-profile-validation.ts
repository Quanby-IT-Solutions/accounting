import { BadRequestException } from "@nestjs/common"

import { normalizeCompanyCorTaxDetails } from "./company-cor-tax-details"

const REQUIRED_COMPANY_FIELDS = [
	["legalName", "Name of Taxpayer"],
	["tradeName", "Trade Name"],
	["tin", "TIN"],
	["branchCode", "Branch Code"],
	["tinIssuanceDate", "TIN Issuance Date"],
	["registeringOffice", "Registering Office"],
	["businessAddress", "Registered Address"],
	["zipCode", "ZIP Code"],
	["registeredEmail", "Registered Email"],
	["registeredPhone", "Registered Phone"],
	["issuingScope", "Issuing Scope"],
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
	normalizeCompanyCorTaxDetails(draft)
	for (const [key, label] of REQUIRED_COMPANY_FIELDS) {
		if (!textValue(draft, key)) throw new BadRequestException(`${label} is required.`)
	}

	if (!/^\d{3}-\d{3}-\d{3}-\d{5}$/.test(textValue(draft, "tin"))) {
		throw new BadRequestException("TIN must be in the format 000-000-000-00000.")
	}
	if (!/^\d{5}$/.test(textValue(draft, "branchCode"))) {
		throw new BadRequestException("Branch Code must contain exactly five digits.")
	}
	const issuanceDate = textValue(draft, "tinIssuanceDate")
	const parsedDate = new Date(`${issuanceDate}T00:00:00.000Z`)
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(issuanceDate) ||
		Number.isNaN(parsedDate.getTime()) ||
		parsedDate.toISOString().slice(0, 10) !== issuanceDate
	) {
		throw new BadRequestException("Enter a valid TIN Issuance Date.")
	}
	const office = textValue(draft, "registeringOffice").toLowerCase().replace(/[_-]/g, " ")
	if (!["head office", "branch"].includes(office)) {
		throw new BadRequestException("Choose Head office or Branch for Registering Office.")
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
	assertPermitDates(draft, "eInvoicePermitNo", "eInvoicePermitIssuedAt", "eInvoicePermitValidUntil")
	const discountCode = textValue(draft, "statutoryDiscountAccountCode")
	if (discountCode && !/^[0-9A-Za-z.-]{1,20}$/.test(discountCode)) {
		throw new BadRequestException("Enter a valid sales discount account code.")
	}
}

function isoDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const parsed = new Date(`${value}T00:00:00.000Z`)
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function assertPermitDates(
	draft: Readonly<Record<string, unknown>>,
	numberKey: string,
	issuedKey: string,
	validKey: string
) {
	const number = textValue(draft, numberKey)
	const issued = textValue(draft, issuedKey)
	const valid = textValue(draft, validKey)
	if (number.length > 80) {
		throw new BadRequestException("Permit to Issue E-Invoice / E-Receipt No. is too long.")
	}
	if ((issued || valid) && !number) {
		throw new BadRequestException(
			"Enter the Permit to Issue E-Invoice / E-Receipt No. for its dates, or leave the dates blank."
		)
	}
	if (issued && !isoDate(issued)) {
		throw new BadRequestException("Enter a valid e-invoice permit date issued.")
	}
	if (valid && !isoDate(valid)) {
		throw new BadRequestException("Enter a valid e-invoice permit Valid Until date.")
	}
	if (valid && !issued) {
		throw new BadRequestException(
			"Enter the e-invoice permit date issued with its Valid Until date."
		)
	}
	if (issued && valid && valid < issued) {
		throw new BadRequestException(
			"E-invoice permit Valid Until cannot be earlier than the date issued."
		)
	}
}
