import { BadRequestException } from "@nestjs/common"

export type CompanyRegisteredTaxType = {
	id: string
	taxType: string
	formType: string
	filingStartDate: string
	filingFrequency: string
	filingDueDate: string
}

/** `field` (SET-1) names the Company Profile key the message belongs to. */
function refuse(message: string, field?: string): never {
	throw new BadRequestException(field ? { message, field } : message)
}

function optionalText(
	value: unknown,
	label: string,
	maxLength: number,
	field?: string
): string | null {
	if (value === undefined || value === null || value === "") return null
	if (typeof value !== "string" || value.trim().length > maxLength) {
		refuse(`${label} must be text of at most ${maxLength} characters.`, field)
	}
	return value.trim() || null
}

function certificateDate(value: unknown, label: string, field?: string): string | null {
	const date = optionalText(value, label, 10, field)
	if (!date) return null
	const parsed = new Date(`${date}T00:00:00.000Z`)
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
		date.startsWith("0000-") ||
		Number.isNaN(parsed.getTime()) ||
		parsed.toISOString().slice(0, 10) !== date
	) {
		refuse(`${label} must be a valid date in YYYY-MM-DD format.`, field)
	}
	return date
}

/** COR facts are supplied as printed; they do not determine filing eligibility or deadlines. */
export function parseCompanyRegisteredTaxTypes(value: unknown): CompanyRegisteredTaxType[] {
	if (value === undefined || value === null || value === "") return []
	let rows: unknown = value
	if (typeof value === "string") {
		if (value.length > 100_000) {
			refuse("Registered Tax Types exceeds the supported size.", "registeredTaxTypes")
		}
		try {
			rows = JSON.parse(value)
		} catch {
			refuse("Registered Tax Types must contain a valid JSON array.", "registeredTaxTypes")
		}
	}
	if (!Array.isArray(rows) || rows.length > 50) {
		refuse("Registered Tax Types must be an array of at most 50 rows.", "registeredTaxTypes")
	}
	const ids = new Set<string>()
	return rows.flatMap((row: unknown, index) => {
		const label = `Registered Tax Type row ${index + 1}`
		if (!row || typeof row !== "object" || Array.isArray(row)) {
			refuse(`${label} must contain the fields printed on the COR.`, `registeredTaxTypes.${index}`)
		}
		const fields = row as Record<string, unknown>
		// SET-2: the row and column a refusal belongs to.
		const at = (key: string) => `registeredTaxTypes.${index}.${key}`
		const id = optionalText(fields.id, `${label} ID`, 80, at("id"))
		if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) {
			refuse(`${label} must have a unique valid ID.`, at("id"))
		}
		ids.add(id)
		const normalized = {
			id,
			taxType: optionalText(fields.taxType, `${label} Tax Type`, 160, at("taxType")) ?? "",
			formType: optionalText(fields.formType, `${label} Form Type`, 80, at("formType")) ?? "",
			filingStartDate:
				certificateDate(
					fields.filingStartDate,
					`${label} Filing Start Date`,
					at("filingStartDate")
				) ?? "",
			filingFrequency:
				optionalText(
					fields.filingFrequency,
					`${label} Filing Frequency`,
					120,
					at("filingFrequency")
				) ?? "",
			filingDueDate:
				optionalText(fields.filingDueDate, `${label} Filing Due Date`, 500, at("filingDueDate")) ??
				"",
		}
		// An untouched added row is not a certificate fact. Keep partial rows once any fact is entered.
		return Object.entries(normalized).some(([key, value]) => key !== "id" && value !== "")
			? [normalized]
			: []
	})
}

export function normalizeCompanyCorTaxDetails(draft: Readonly<Record<string, unknown>>) {
	return {
		dtiPsicDescriptor: optionalText(
			draft.dtiPsicDescriptor,
			"Line of Business / Registered Activity",
			2000,
			"dtiPsicDescriptor"
		),
		taxpayerType: optionalText(draft.taxpayerType, "Taxpayer Type", 160, "taxpayerType"),
		psicCode: optionalText(draft.psicCode, "PSIC Code", 50, "psicCode"),
		businessRegistrationCategory: optionalText(
			draft.businessRegistrationCategory,
			"Business Registration Category",
			160,
			"businessRegistrationCategory"
		),
		businessRegistrationDate: certificateDate(
			draft.businessRegistrationDate,
			"Business Registration Date",
			"businessRegistrationDate"
		),
		registeredTaxTypes: parseCompanyRegisteredTaxTypes(draft.registeredTaxTypes),
	}
}
