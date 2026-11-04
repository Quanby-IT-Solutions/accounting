/** Base statutory rules only. Calendar extensions must be verified before a deadline is final. */
export const BIR_FILING_RULE_VERSION = "base-2026-10-28-v1"
export const BIR_FORM_CODES = [
	"0605",
	"0619-E",
	"0619-F",
	"1601-C",
	"1601-EQ",
	"1601-FQ",
	"1604-C",
	"1604-E",
	"1604-F",
	"1700",
	"1701",
	"1701-MS",
	"1701A",
	"1701Q",
	"1702Q",
	"1702-EX",
	"1702-RT",
	"1702-MX",
	"2000-DST",
	"2550Q",
	"2551Q",
] as const
export function canonicalBirForm(value: unknown): string | null {
	if (typeof value !== "string") return null
	const key = value.trim().toUpperCase().replace(/[\s-]/g, "")
	return BIR_FORM_CODES.find(code => code.replace(/-/g, "") === key) ?? null
}
export function registeredBirFormCodes(rows: unknown): string[] {
	if (!Array.isArray(rows)) return []
	return [
		...new Set(
			rows.flatMap(row => {
				const code = canonicalBirForm(row && typeof row === "object" ? row.formType : null)
				return code ? [code] : []
			})
		),
	]
}
const GUIDE = "https://bir-cdn.bir.gov.ph/BIR/pdf/TAXPAYERS%20GUIDE%20FOR%20ONLINE%20SELLERS.pdf"
const WITHHOLDING = "https://bir-cdn.bir.gov.ph/local/pdf/RMC%2073-2018.pdf"
const ANNUAL = "https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2062-2023.pdf"
const DST = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2018-2024.pdf"
const COMPENSATION =
	"https://bir-cdn.bir.gov.ph/local/pdf/1601C%20final%20Jan%202018%20with%20DPA.pdf"
const QUARTER_WITHHOLDING =
	"https://efps.bir.gov.ph/efps-war/EFPSWeb_war/forms2018Version/1601EQ/1601eq_guidelines.html"
export function birDeadlineRule(form: string): { description: string; source: string } {
	const code = canonicalBirForm(form)
	if (code === "2550Q" || code === "2551Q")
		return { description: "25 days after the taxable quarter ends.", source: GUIDE }
	if (code === "1701Q")
		return {
			description: "First three calendar quarters: May 15, August 15, and November 15.",
			source: GUIDE,
		}
	if (code === "1702Q")
		return {
			description: "60 days after each of the first three taxable quarters ends.",
			source: GUIDE,
		}
	if (code?.startsWith("1702-"))
		return {
			description: "15th day of the fourth month after the taxable year ends.",
			source: GUIDE,
		}
	if (["1700", "1701", "1701A", "1701-MS"].includes(code ?? ""))
		return {
			description:
				"April 15 following the calendar year; verify the applicable form version and extensions.",
			source:
				code === "1700"
					? DST
					: code === "1701-MS"
						? "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2034-2025%20Annex%20A.pdf"
						: GUIDE,
		}
	if (code === "0619-E" || code === "0619-F")
		return {
			description:
				"First two months of each calendar quarter only. Non-eFPS: 10th day of the following month. eFPS requires its applicable filing schedule.",
			source: WITHHOLDING,
		}
	if (code === "1601-C")
		return {
			description:
				"Non-eFPS: 10th day of the following month; December: January 15. eFPS requires its applicable filing schedule.",
			source: COMPENSATION,
		}
	if (code === "1601-EQ" || code === "1601-FQ")
		return {
			description: "Last day of the month following the calendar quarter.",
			source:
				code === "1601-FQ"
					? "https://bir-cdn.bir.gov.ph/local/pdf/1601-FQ%20Jan%202018%20Guide.pdf"
					: QUARTER_WITHHOLDING,
		}
	if (code?.startsWith("1604-"))
		return {
			description:
				code === "1604-E"
					? "March 1 following the calendar year."
					: "January 31 following the calendar year.",
			source: ANNUAL,
		}
	if (code === "2000-DST")
		return {
			description:
				"Monthly declaration: within five days after month-end. Transaction-specific DST events require review.",
			source: DST,
		}
	return {
		description: "No fixed recurring deadline. Use the verified payment obligation or assessment.",
		source: "",
	}
}
export type BirDeadlineInput = {
	formType: string
	periodStart: string
	periodEnd: string
	filingChannel?: "non_efps" | "efps" | "unknown"
	fiscalYearEndMonth?: number
}
export type BirDeadlineResult = {
	status: "base_calculated" | "needs_review" | "not_applicable"
	baseDueDate: string | null
	finalDueDate: null
	explanation: string
	rule: string
	source: string
	ruleVersion: string
}
export function isFilingDate(value: unknown): value is string {
	if (
		typeof value !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
		Number(value.slice(0, 4)) < 1900
	)
		return false
	const d = new Date(`${value  }T00:00:00Z`)
	return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
}
const date = (y: number, m: number, d: number) =>
	new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
export function calculateBirDeadline(
	input: BirDeadlineInput,
	registrations: unknown
): BirDeadlineResult {
	const code = canonicalBirForm(input.formType)
	if (!code || !registeredBirFormCodes(registrations).includes(code))
		throw new Error("This BIR form is not registered for your company.")
	const { periodStart: start, periodEnd: end } = input
	if (!isFilingDate(start) || !isFilingDate(end) || start > end)
		throw new Error("Enter a valid return period.")
	const rule = birDeadlineRule(code)
	const result = (
		status: BirDeadlineResult["status"],
		explanation: string,
		baseDueDate: string | null = null
	): BirDeadlineResult => ({
		status,
		baseDueDate,
		finalDueDate: null,
		explanation,
		rule: rule.description,
		source: rule.source,
		ruleVersion: BIR_FILING_RULE_VERSION,
	})
	const rows = (registrations as Array<Record<string, unknown>>).filter(
		row => row && canonicalBirForm(row.formType) === code
	)
	const dates = [...new Set(rows.map(row => row.filingStartDate))]
	if (dates.length !== 1 || !isFilingDate(dates[0]))
		return result("needs_review", "Provide one unambiguous filing start date in Company Profile.")
	if (end < dates[0])
		return result("not_applicable", "This period ends before the registered filing start date.")
	if (start < dates[0])
		return result(
			"needs_review",
			"Registration begins during this period. Confirm the first-period treatment before calculating its deadline."
		)
	if (Number(start.slice(0, 4)) < 2024)
		return result(
			"needs_review",
			"Historical periods before 2024 require verification of the applicable rules and extensions."
		)
	if (code === "0605") return result("needs_review", rule.description)
	if (!input.filingChannel || input.filingChannel === "unknown")
		return result("needs_review", "Select the filing channel to calculate a base deadline.")
	if (!["non_efps", "efps"].includes(input.filingChannel))
		throw new Error("Select a valid filing channel.")
	if (input.filingChannel === "efps" && ["0619-E", "0619-F", "1601-C"].includes(code))
		return result(
			"needs_review",
			"The applicable eFPS industry-group filing and payment schedule must be verified."
		)
	const y = Number(end.slice(0, 4)),
		m = Number(end.slice(5, 7)) - 1
	const yearEnd = input.fiscalYearEndMonth ?? 12
	if (!Number.isInteger(yearEnd) || yearEnd < 1 || yearEnd > 12)
		throw new Error("Choose a valid fiscal year-end month.")
	const monthly = ["0619-E", "0619-F", "1601-C", "2000-DST"].includes(code)
	const quarterly = ["2550Q", "2551Q", "1701Q", "1702Q", "1601-EQ", "1601-FQ"].includes(code)
	const fiscalAllowed = ["2550Q", "2551Q", "1702Q", "1702-EX", "1702-RT", "1702-MX"].includes(code)
	if (!fiscalAllowed && yearEnd !== 12) throw new Error("This form uses calendar periods.")
	let due: string
	if (monthly) {
		if (start !== date(y, m, 1) || end !== date(y, m + 1, 0))
			throw new Error("Select one complete calendar month.")
		if (["0619-E", "0619-F"].includes(code) && (m + 1) % 3 === 0)
			throw new Error("Use the quarterly withholding return for the third month of a quarter.")
		due = date(y, m + 1, code === "2000-DST" ? 5 : code === "1601-C" && m === 11 ? 15 : 10)
	} else if (quarterly) {
		const offset = (((m + 1 - yearEnd) % 12) + 12) % 12
		if (offset % 3 !== 0 || start !== date(y, m - 2, 1) || end !== date(y, m + 1, 0))
			throw new Error("Select a complete quarter aligned to the year-end month.")
		const quarter = offset === 0 ? 4 : offset / 3
		if (["1701Q", "1702Q"].includes(code) && quarter === 4)
			throw new Error("Quarterly income tax returns cover only the first three quarters.")
		if (code === "1701Q") due = date(y, m + 2, 15)
		else if (code === "1702Q") due = date(y, m + 1, 60)
		else if (code.startsWith("1601-")) due = date(y, m + 2, 0)
		else due = date(y, m + 1, 25)
	} else {
		if (m + 1 !== yearEnd || start !== date(y, m - 11, 1) || end !== date(y, m + 1, 0))
			throw new Error("Select one complete calendar or fiscal year.")
		due =
			code === "1604-E"
				? date(y + 1, 2, 1)
				: code.startsWith("1604-")
					? date(y + 1, 0, 31)
					: date(y, m + 4, 15)
	}
	if (!isFilingDate(due)) throw new Error("The calculated date is outside the supported range.")
	return result(
		"base_calculated",
		"Base statutory deadline only. Verify holidays, weekends, special extensions and separate payment requirements before filing. No final adjusted deadline has been assigned.",
		due
	)
}
