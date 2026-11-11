import { z } from "zod"

const text = z.string().trim().max(500).default("")
const money = z
	.string()
	.trim()
	.regex(
		/^(?:|\d{1,14}(?:\.\d{1,2})?)$/,
		"Use a nonnegative amount with at most two decimal places."
	)
	.default("")
const optionalDate = z
	.string()
	.refine(value => value === "" || validDate(value), "Use a valid YYYY-MM-DD date.")
	.default("")
function validDate(value: string) {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number(value.slice(0, 4)) >= 1900 &&
		Number.isFinite(Date.parse(value)) &&
		new Date(value).toISOString().slice(0, 10) === value
	)
}
export const CwtDirectionSchema = z.enum(["sales", "purchases"])
export type CwtDirection = z.infer<typeof CwtDirectionSchema>
export const CwtRowSchema = z.object({
	incomePayment: text,
	atc: z.string().trim().toUpperCase().max(5).default(""),
	firstMonth: money,
	secondMonth: money,
	thirdMonth: money,
	taxWithheld: money,
})
export const CwtFormDataSchema = z.object({
	periodFrom: optionalDate,
	periodTo: optionalDate,
	payeeTin: text,
	payeeName: text,
	payeeAddress: text,
	payeeZipCode: text,
	payeeForeignAddress: text,
	payorTin: text,
	payorName: text,
	payorAddress: text,
	payorZipCode: text,
	incomeRows: z.array(CwtRowSchema).max(10).default([]),
	businessRows: z.array(CwtRowSchema).max(10).default([]),
	payorSignatoryName: text,
	payorSignatoryTitle: text,
	payorSignatoryTin: text,
	payorAccreditationNo: text,
	payorAccreditationIssuedAt: optionalDate,
	payorAccreditationExpiresAt: optionalDate,
	payeeSignatoryName: text,
	payeeSignatoryTitle: text,
	payeeSignatoryTin: text,
	payeeAccreditationNo: text,
	payeeAccreditationIssuedAt: optionalDate,
	payeeAccreditationExpiresAt: optionalDate,
	ewtConfirmed: z.boolean().default(false),
	evidenceReference: text,
})
export type CwtFormData = z.infer<typeof CwtFormDataSchema>
export const CwtPeriodSchema = z.object({
	direction: CwtDirectionSchema,
	year: z.number().int().min(1900).max(9999),
	quarter: z.number().int().min(1).max(4),
})
export const CwtBookAllocationSchema = z
	.object({
		sourceId: z.number().int().positive(),
		journalLineId: z.number().int().positive(),
		section: z.enum(["income", "business"]),
		atc: z
			.string()
			.trim()
			.toUpperCase()
			.regex(/^[A-Z]{2}\d{3}$/),
		incomePayment: z.string().trim().min(1).max(100),
		taxBase: z
			.string()
			.trim()
			.regex(/^\d{1,14}(?:\.\d{1,2})?$/),
		recognitionDate: z.string().refine(validDate, "Use a valid YYYY-MM-DD date."),
		/** Mapping is verified; certificate review/receipt still requires its separate confirmation and lifecycle. */
		confirmed: z.literal(true),
	})
	.strict()
export type CwtBookAllocation = z.infer<typeof CwtBookAllocationSchema>
export const CwtBookLineSchema = z.object({
	id: z.number().int().positive(),
	entryId: z.number().int().positive(),
	date: z.string(),
	reference: z.string(),
	accountId: z.number().int().positive(),
	accountCode: z.string(),
	accountName: z.string(),
	debitAmount: z.string(),
	creditAmount: z.string(),
	customerId: z.number().int().positive().nullable(),
	supplierId: z.number().int().positive().nullable(),
	partyTin: z.string(),
	partyName: z.string(),
	sourceId: z.number().int().positive().nullable(),
})
export type CwtBookLine = z.infer<typeof CwtBookLineSchema>
export const CwtBookLinesSchema = z.object({ lines: z.array(CwtBookLineSchema) })
export const CwtPrefillInputSchema = CwtPeriodSchema.extend({
	automatic: z.boolean().optional(),
	sourceIds: z.array(z.number().int().positive()).max(100).default([]),
	bookAllocations: z.array(CwtBookAllocationSchema).max(100).default([]),
})
export const CwtSaveInputSchema = CwtPrefillInputSchema.extend({
	id: z.number().int().positive().optional(),
	expectedUpdatedAt: z.string().datetime().optional(),
	sourceHash: z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.optional(),
	certificateReference: z.string().trim().max(200).default(""),
	formData: CwtFormDataSchema,
})
	.strict()
	.superRefine((input, context) => {
		if (input.id !== undefined && input.expectedUpdatedAt === undefined)
			context.addIssue({
				code: "custom",
				path: ["expectedUpdatedAt"],
				message: "Reload the certificate before updating an existing draft.",
			})
	})
export type CwtSaveInput = z.infer<typeof CwtSaveInputSchema>
export const CwtIdSchema = z.object({
	id: z.coerce.number().int().positive(),
	direction: CwtDirectionSchema,
})
export const CwtListSchema = z.object({
	direction: CwtDirectionSchema,
	year: z.number().int().min(1900).max(9999).optional(),
})
export const CwtOutputSchema = CwtIdSchema.extend({ expectedUpdatedAt: z.string().datetime() })
export const CwtStatusSchema = CwtOutputSchema.extend({
	status: z.enum(["reviewed", "finalized", "submitted", "voided"]),
})
export const CwtSourceSchema = z.object({
	id: z.number().int().positive(),
	reference: z.string(),
	date: z.string(),
	partyId: z.number().int().positive().nullable(),
	partyName: z.string(),
	partyTin: z.string(),
	partyAddress: z.string(),
	incomeAmount: z.string(),
	/** Historical source hash compatibility; not the pre-VAT base used for book allocation. */
	recordedGrossAmount: z.string().optional(),
	withholdingAmount: z.string().nullable(),
})
export type CwtSource = z.infer<typeof CwtSourceSchema>
export const CwtSourcesSchema = z.object({
	sources: z.array(CwtSourceSchema),
	warnings: z.array(z.string()),
})
export const CwtPrefillSchema = z.object({
	automatic: z.boolean().optional(),
	formData: CwtFormDataSchema,
	sourceSnapshots: z.array(CwtSourceSchema),
	bookAllocations: z.array(CwtBookAllocationSchema),
	bookSnapshots: z.array(CwtBookLineSchema),
	sourceIds: z.array(z.number().int().positive()),
	sourceHash: z.string(),
	warnings: z.array(z.string()),
	periodStart: z.string(),
	periodEnd: z.string(),
})
export const CwtAutofillSchema = z.object({
	groups: z.array(
		z.object({
			key: z.string(),
			partyName: z.string(),
			partyTin: z.string(),
			recordedWithholdingAmount: z.string().nullable(),
			ready: z.boolean(),
			missingFacts: z.array(z.string()),
			existingCertificateIds: z.array(z.number().int().positive()),
			prefill: CwtPrefillSchema,
		})
	),
	warnings: z.array(z.string()),
})
export type CwtAutofill = z.infer<typeof CwtAutofillSchema>
export { aggregateCwtBookAllocations } from "./bir-2307-book.js"
export function cwtPeriod(year: number, quarter: number) {
	if (
		!Number.isInteger(year) ||
		year < 1900 ||
		year > 9999 ||
		!Number.isInteger(quarter) ||
		quarter < 1 ||
		quarter > 4
	)
		throw new Error("Choose a valid calendar year and quarter.")
	const month = (quarter - 1) * 3 + 1
	return {
		start: `${year}-${String(month).padStart(2, "0")}-01`,
		end: `${year}-${String(month + 2).padStart(2, "0")}-${new Date(Date.UTC(year, month + 2, 0)).getUTCDate()}`,
	}
}
export function cwtCents(value: string | undefined) {
	if (value === undefined || value === "") return 0n
	if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value))
		throw new Error("Use nonnegative certificate amounts with at most two decimal places.")
	const [whole, fraction = ""] = value.split(".")
	return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
}
export function cwtMoney(value: bigint) {
	return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`
}
export function cwtTotals(data: Pick<CwtFormData, "incomeRows" | "businessRows">) {
	const sum = (rows: CwtFormData["incomeRows"]) => ({
		income: cwtMoney(
			rows.reduce(
				(total, row) =>
					total + cwtCents(row.firstMonth) + cwtCents(row.secondMonth) + cwtCents(row.thirdMonth),
				0n
			)
		),
		withheld: cwtMoney(rows.reduce((total, row) => total + cwtCents(row.taxWithheld), 0n)),
	})
	return { income: sum(data.incomeRows), business: sum(data.businessRows) }
}
export function assertCwtReady(data: CwtFormData, certificateReference = "") {
	if (certificateReference.length > 200)
		throw new Error("Keep the optional control/reference within 200 characters.")
	for (const party of ["payee", "payor"] as const) {
		const tin = data[`${party}Tin`]
		if (
			!/^[\d -]+$/.test(tin) ||
			![9, 12, 14].includes(tin.replace(/\D/g, "").length) ||
			/^0+$/.test(tin.replace(/\D/g, ""))
		)
			throw new Error(`Confirm the ${party} TIN.`)
		if (!data[`${party}Name`] || !data[`${party}Address`])
			throw new Error(`Complete the ${party} name and registered address.`)
		if (data[`${party}ZipCode`] && !/^\d{4}$/.test(data[`${party}ZipCode`]))
			throw new Error(`Use a four-digit ${party} ZIP code or leave it blank.`)
		const signatoryTin = data[`${party}SignatoryTin`]
		if (
			signatoryTin &&
			(!/^[\d -]+$/.test(signatoryTin) ||
				![9, 12, 14].includes(signatoryTin.replace(/\D/g, "").length))
		)
			throw new Error(`Confirm the ${party} signatory TIN.`)
		const issued = data[`${party}AccreditationIssuedAt`],
			expires = data[`${party}AccreditationExpiresAt`]
		if (issued && expires && issued > expires)
			throw new Error(`The ${party} accreditation expiry must follow its issue date.`)
	}
	if (!data.ewtConfirmed || !data.evidenceReference)
		throw new Error(
			"Review the actual creditable withholding certificate/support and confirm its ATCs, monthly income payments and tax withheld. Final withholding is not Form 2307."
		)
	const rows = [...data.incomeRows, ...data.businessRows]
	if (!rows.length) throw new Error("Enter at least one actual creditable withholding row.")
	for (const row of rows) {
		const income = cwtCents(row.firstMonth) + cwtCents(row.secondMonth) + cwtCents(row.thirdMonth)
		const withheld = cwtCents(row.taxWithheld)
		if (
			[row.firstMonth, row.secondMonth, row.thirdMonth, row.taxWithheld].some(
				value => cwtCents(value) > 999_999_999_999n
			) ||
			income > 999_999_999_999n
		)
			throw new Error("A certificate amount exceeds the official form's printed capacity.")
		if (
			!row.incomePayment ||
			!/^[A-Z]{2}\d{3}$/.test(row.atc) ||
			[row.firstMonth, row.secondMonth, row.thirdMonth, row.taxWithheld].some(
				value => value === ""
			) ||
			income <= 0n ||
			withheld <= 0n ||
			withheld > income
		)
			throw new Error(
				"Complete every row with its actual income description, verified ATC, all three monthly income payments (enter zero explicitly where applicable) and creditable tax withheld."
			)
	}
	for (const group of [data.incomeRows, data.businessRows]) {
		const income = group.reduce(
			(total, row) =>
				total + cwtCents(row.firstMonth) + cwtCents(row.secondMonth) + cwtCents(row.thirdMonth),
			0n
		)
		const withheld = group.reduce((total, row) => total + cwtCents(row.taxWithheld), 0n)
		if (income > 999_999_999_999n || withheld > 999_999_999_999n)
			throw new Error("Certificate totals exceed the official form's printed capacity.")
	}
}
