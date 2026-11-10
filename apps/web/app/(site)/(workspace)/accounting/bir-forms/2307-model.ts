export type Bir2307Direction = "sales" | "purchases"

export type Bir2307Row = {
	incomePayment: string
	atc: string
	firstMonth: string
	secondMonth: string
	thirdMonth: string
	taxWithheld: string
}

export type Bir2307FormData = {
	periodFrom: string
	periodTo: string
	payeeTin: string
	payeeName: string
	payeeAddress: string
	payeeZipCode: string
	payeeForeignAddress: string
	payorTin: string
	payorName: string
	payorAddress: string
	payorZipCode: string
	incomeRows: Bir2307Row[]
	businessRows: Bir2307Row[]
	payorSignatoryName: string
	payorSignatoryTitle: string
	payorSignatoryTin: string
	payorAccreditationNo: string
	payorAccreditationIssuedAt: string
	payorAccreditationExpiresAt: string
	payeeSignatoryName: string
	payeeSignatoryTitle: string
	payeeSignatoryTin: string
	payeeAccreditationNo: string
	payeeAccreditationIssuedAt: string
	payeeAccreditationExpiresAt: string
	ewtConfirmed: boolean
	evidenceReference: string
}

export const BIR_2307_MAX_ROWS = 10
export const BIR_2307_MAX_AMOUNT_CENTS = 999_999_999_999n
export const BIR_2307_MAX_EVIDENCE_REFERENCE_LENGTH = 500
export const BIR_2307_MONEY_KEYS = [
	"firstMonth",
	"secondMonth",
	"thirdMonth",
	"taxWithheld",
] as const

export function createEmptyBir2307Row(): Bir2307Row {
	return {
		incomePayment: "",
		atc: "",
		firstMonth: "",
		secondMonth: "",
		thirdMonth: "",
		taxWithheld: "",
	}
}

export function createDefaultBir2307FormData(_direction?: Bir2307Direction): Bir2307FormData {
	return {
		periodFrom: "",
		periodTo: "",
		payeeTin: "",
		payeeName: "",
		payeeAddress: "",
		payeeZipCode: "",
		payeeForeignAddress: "",
		payorTin: "",
		payorName: "",
		payorAddress: "",
		payorZipCode: "",
		incomeRows: [createEmptyBir2307Row()],
		businessRows: [],
		payorSignatoryName: "",
		payorSignatoryTitle: "",
		payorSignatoryTin: "",
		payorAccreditationNo: "",
		payorAccreditationIssuedAt: "",
		payorAccreditationExpiresAt: "",
		payeeSignatoryName: "",
		payeeSignatoryTitle: "",
		payeeSignatoryTin: "",
		payeeAccreditationNo: "",
		payeeAccreditationIssuedAt: "",
		payeeAccreditationExpiresAt: "",
		ewtConfirmed: false,
		evidenceReference: "",
	}
}

function text(value: unknown) {
	return typeof value === "string"
		? value
		: typeof value === "number" && Number.isFinite(value)
			? String(value)
			: ""
}

export function normalizeBir2307FormData(
	value: unknown,
	direction?: Bir2307Direction
): Bir2307FormData {
	const normalized = createDefaultBir2307FormData(direction)
	if (!value || typeof value !== "object") return normalized
	const source = value as Record<string, unknown>
	for (const key of Object.keys(normalized) as (keyof Bir2307FormData)[]) {
		if (key === "incomeRows" || key === "businessRows") {
			if (Array.isArray(source[key]))
				normalized[key] = source[key].map(row => {
					const fields = row && typeof row === "object" ? (row as Record<string, unknown>) : {}
					return Object.fromEntries(
						Object.keys(createEmptyBir2307Row()).map(field => [field, text(fields[field])])
					) as Bir2307Row
				})
		} else if (key === "ewtConfirmed") normalized[key] = source[key] === true
		else normalized[key] = text(source[key])
	}
	return normalized
}

/** Exact decimal parsing; empty fields remain unentered and contribute zero to displayed totals. */
export function bir2307AmountCents(value: string): bigint {
	const entered = value.trim()
	if (!entered) return 0n
	if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(entered)) {
		throw new Error("Enter a nonnegative amount with no more than two decimal places.")
	}
	const [whole, fraction = ""] = entered.split(".")
	const cents = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
	if (cents > BIR_2307_MAX_AMOUNT_CENTS)
		throw new Error("The amount exceeds the space available on the printed certificate.")
	return cents
}

export function isBir2307RowEntered(row: Bir2307Row) {
	return Object.values(row).some(value => value.trim() !== "")
}

export function calculateBir2307Totals(rows: Bir2307Row[]) {
	const totals = { firstMonth: 0n, secondMonth: 0n, thirdMonth: 0n, taxWithheld: 0n }
	for (const row of rows)
		for (const key of BIR_2307_MONEY_KEYS) totals[key] += bir2307AmountCents(row[key])
	return {
		firstMonth: Number(totals.firstMonth) / 100,
		secondMonth: Number(totals.secondMonth) / 100,
		thirdMonth: Number(totals.thirdMonth) / 100,
		total: Number(totals.firstMonth + totals.secondMonth + totals.thirdMonth) / 100,
		taxWithheld: Number(totals.taxWithheld) / 100,
	}
}

export function isBir2307Date(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) return false
	const date = new Date(`${value}T00:00:00Z`)
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateBir2307FormData(data: Bir2307FormData, options?: { preview?: boolean }) {
	const errors: Record<string, string> = {}
	const required = !options?.preview
	for (const key of ["periodFrom", "periodTo"] as const) {
		if ((!data[key] && required) || (data[key] && !isBir2307Date(data[key])))
			errors[key] = "Enter a valid certificate date."
	}
	if (isBir2307Date(data.periodFrom) && isBir2307Date(data.periodTo)) {
		if (data.periodTo < data.periodFrom)
			errors.periodTo = "The ending date must be on or after the starting date."
		const quarter = (value: string) =>
			`${value.slice(0, 4)}-${Math.floor((Number(value.slice(5, 7)) - 1) / 3)}`
		if (quarter(data.periodFrom) !== quarter(data.periodTo))
			errors.periodTo = "Use a period within one calendar quarter."
	}
	for (const party of ["payee", "payor"] as const) {
		for (const field of ["Name", "Address", "Tin"] as const) {
			const key = `${party}${field}` as const
			if (required && !data[key].trim())
				errors[key] = `Enter the ${party}'s ${field.toLowerCase()}.`
		}
		for (const suffix of ["Tin", "SignatoryTin"] as const) {
			const key = `${party}${suffix}` as const
			if (
				data[key].trim() &&
				(!/^[\d -]+$/.test(data[key]) ||
					![9, 12, 14].includes(data[key].replace(/\D/g, "").length) ||
					(suffix === "Tin" && /^0+$/.test(data[key].replace(/\D/g, ""))))
			)
				errors[key] = "Enter a 9-digit TIN with an optional 3- or 5-digit branch code."
		}
		const zipKey = `${party}ZipCode` as const
		if (data[zipKey] && !/^\d{4}$/.test(data[zipKey]))
			errors[zipKey] = "Enter a four-digit ZIP code."
		for (const suffix of ["AccreditationIssuedAt", "AccreditationExpiresAt"] as const) {
			const key = `${party}${suffix}` as const
			if (data[key] && !isBir2307Date(data[key])) errors[key] = "Enter a valid accreditation date."
		}
		if (
			data[`${party}AccreditationIssuedAt`] &&
			data[`${party}AccreditationExpiresAt`] &&
			data[`${party}AccreditationExpiresAt`] < data[`${party}AccreditationIssuedAt`]
		)
			errors[`${party}AccreditationExpiresAt`] =
				"The expiry date must be on or after the issue date."
	}
	let rowCount = 0
	for (const section of ["incomeRows", "businessRows"] as const) {
		const sectionName =
			section === "incomeRows" ? "Expanded withholding" : "Business tax withholding"
		let sectionIncome = 0n
		let sectionWithheld = 0n
		let sectionAmountsValid = true
		if (data[section].length > BIR_2307_MAX_ROWS)
			errors[section] =
				"The official certificate has ten rows in each section. Use a separate certificate for additional rows."
		data[section].forEach((row, index) => {
			if (!isBir2307RowEntered(row)) {
				if (required)
					errors[`${section}.${index}.incomePayment`] =
						"Complete this withholding row or remove it."
				return
			}
			rowCount += 1
			const prefix = `${section}.${index}`
			if (required && !row.incomePayment.trim())
				errors[`${prefix}.incomePayment`] = "Describe the income payment."
			if ((required || row.atc.trim()) && !/^[A-Z]{2}\d{3}$/.test(row.atc.trim().toUpperCase()))
				errors[`${prefix}.atc`] =
					"Enter the verified creditable withholding ATC (two letters and three digits)."
			let valid = true
			for (const key of BIR_2307_MONEY_KEYS)
				try {
					bir2307AmountCents(row[key])
				} catch (error) {
					errors[`${prefix}.${key}`] = (error as Error).message
					valid = false
					sectionAmountsValid = false
				}
			if (valid) {
				const base =
					bir2307AmountCents(row.firstMonth) +
					bir2307AmountCents(row.secondMonth) +
					bir2307AmountCents(row.thirdMonth)
				const withheld = bir2307AmountCents(row.taxWithheld)
				sectionIncome += base
				sectionWithheld += withheld
				if (base > BIR_2307_MAX_AMOUNT_CENTS)
					errors[`${prefix}.total`] =
						`${sectionName}, row ${index + 1}: total income payment exceeds the supported certificate limit of 9,999,999,999.99.`
				if (required) {
					for (const key of BIR_2307_MONEY_KEYS)
						if (!row[key].trim())
							errors[`${prefix}.${key}`] =
								"Enter the actual amount; enter zero explicitly where applicable."
					if (base <= 0n)
						errors[`${prefix}.firstMonth`] = "Enter the supported monthly income payment amount."
					if (!row.taxWithheld.trim())
						errors[`${prefix}.taxWithheld`] = "Enter the actual tax withheld; no rate is assumed."
					else if (withheld <= 0n || withheld > base)
						errors[`${prefix}.taxWithheld`] =
							"The actual tax withheld must be greater than zero and cannot exceed the income payment."
				}
			}
		})
		if (sectionAmountsValid) {
			if (sectionIncome > BIR_2307_MAX_AMOUNT_CENTS)
				errors[`${section}.total`] =
					`${sectionName}: total income payments exceed the supported certificate limit of 9,999,999,999.99.`
			if (sectionWithheld > BIR_2307_MAX_AMOUNT_CENTS)
				errors[`${section}.taxWithheld`] =
					`${sectionName}: total tax withheld exceeds the supported certificate limit of 9,999,999,999.99.`
		}
	}
	if (required && !rowCount) errors.incomeRows = "Enter at least one supported withholding row."
	if (required && !data.ewtConfirmed)
		errors.ewtConfirmed =
			"Confirm that the amounts are creditable withholding supported by the certificate or source evidence."
	if (required && !data.evidenceReference.trim())
		errors.evidenceReference = "Add a reference to the supporting certificate or payment evidence."
	if (data.evidenceReference.trim().length > BIR_2307_MAX_EVIDENCE_REFERENCE_LENGTH)
		errors.evidenceReference =
			"Keep the supporting document reference or review note within 500 characters."
	return errors
}
