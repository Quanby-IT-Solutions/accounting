import { BadRequestException } from "@nestjs/common"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"

import { normalizeCompanyCorTaxDetails } from "./company-cor-tax-details"

/**
 * A refused Company Profile field (SET-1): the message is unchanged, and
 * `field` names the draft key so a client can show it on that field. The
 * exception filter returns it as `error.details.field`.
 */
export function invalidCompanyField(field: string, message: string): never {
	throw new BadRequestException({ message, field })
}

const REQUIRED_COMPANY_FIELDS = [
	["legalName", "Name of Taxpayer"],
	["tradeName", "Trade Name"],
	["tin", "TIN"],
	["branchCode", "Branch Code"],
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
	const cor = normalizeCompanyCorTaxDetails(draft)
	if (cor.businessRegistrationDate && cor.businessRegistrationDate > philippineDateOnly(new Date()))
		invalidCompanyField(
			"businessRegistrationDate",
			"Business Registration Date cannot be in the future."
		)
	for (const [key, label] of REQUIRED_COMPANY_FIELDS) {
		if (!textValue(draft, key)) invalidCompanyField(key, `${label} is required.`)
	}

	if (!/^\d{3}-\d{3}-\d{3}-\d{5}$/.test(textValue(draft, "tin"))) {
		invalidCompanyField("tin", "TIN must be in the format 000-000-000-00000.")
	}
	if (!/^\d{5}$/.test(textValue(draft, "branchCode"))) {
		invalidCompanyField("branchCode", "Branch Code must contain exactly five digits.")
	}
	// TIN Issuance Date is no longer asked for (owner, 2026-12-18); a value
	// already on file is still checked when it is sent back.
	const issuanceDate = textValue(draft, "tinIssuanceDate")
	const parsedDate = new Date(`${issuanceDate}T00:00:00.000Z`)
	if (
		issuanceDate &&
		(!/^\d{4}-\d{2}-\d{2}$/.test(issuanceDate) ||
			Number.isNaN(parsedDate.getTime()) ||
			parsedDate.toISOString().slice(0, 10) !== issuanceDate)
	) {
		invalidCompanyField("tinIssuanceDate", "Enter a valid TIN Issuance Date.")
	}
	// A registration fact cannot postdate today's Philippine business date (SET-1).
	if (issuanceDate && issuanceDate > philippineDateOnly(new Date()))
		invalidCompanyField("tinIssuanceDate", "TIN Issuance Date cannot be in the future.")
	const office = textValue(draft, "registeringOffice").toLowerCase().replace(/[_-]/g, " ")
	if (!["head office", "branch"].includes(office)) {
		invalidCompanyField("registeringOffice", "Choose Head office or Branch for Registering Office.")
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textValue(draft, "registeredEmail"))) {
		invalidCompanyField("registeredEmail", "Enter a valid Registered Email address.")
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
		invalidCompanyField(
			"issuingScope",
			"Choose Goods, Service, or Goods and Services for Issuing Scope."
		)
	}

	const regime = textValue(draft, "businessTaxRegime").toLowerCase()
	if (
		!["vat", "vat_registered", "vat registered", "non_vat", "non-vat", "non vat"].includes(regime)
	) {
		invalidCompanyField(
			"businessTaxRegime",
			"Choose VAT registered or Non-VAT before saving the company profile."
		)
	}
	if (
		!["micro", "small", "medium", "large"].includes(
			textValue(draft, "vatTaxpayerClassification").toLowerCase()
		)
	) {
		invalidCompanyField(
			"vatTaxpayerClassification",
			"Choose a Taxpayer Size Classification: micro, small, medium, or large."
		)
	}

	// "Availing of tax relief" is no longer asked for (owner, 2026-12-18): a
	// blank answer is saved as "no". A value sent must still be Yes or No.
	const relief = textValue(draft, "taxRelief").toLowerCase()
	if (
		draft.taxRelief !== undefined &&
		draft.taxRelief !== "" &&
		relief !== "yes" &&
		relief !== "no"
	) {
		invalidCompanyField("taxRelief", "Choose Yes or No for Availing of Tax Relief.")
	}
	if (relief === "yes" && !textValue(draft, "taxReliefDetails")) {
		invalidCompanyField(
			"taxReliefDetails",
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
	// Each refusal names its draft key (SET-2) so a client can show it there.
	if (number.length > 80) {
		invalidCompanyField(numberKey, "Permit to Issue E-Invoice / E-Receipt No. is too long.")
	}
	if ((issued || valid) && !number) {
		invalidCompanyField(
			numberKey,
			"Enter the Permit to Issue E-Invoice / E-Receipt No. for its dates, or leave the dates blank."
		)
	}
	if (issued && !isoDate(issued)) {
		invalidCompanyField(issuedKey, "Enter a valid e-invoice permit date issued.")
	}
	if (valid && !isoDate(valid)) {
		invalidCompanyField(validKey, "Enter a valid e-invoice permit Valid Until date.")
	}
	if (valid && !issued) {
		invalidCompanyField(
			issuedKey,
			"Enter the e-invoice permit date issued with its Valid Until date."
		)
	}
	if (issued && valid && valid < issued) {
		invalidCompanyField(
			validKey,
			"E-invoice permit Valid Until cannot be earlier than the date issued."
		)
	}
}
