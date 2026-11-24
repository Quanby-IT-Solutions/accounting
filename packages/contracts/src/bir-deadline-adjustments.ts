import {
	calculateBirDeadline,
	canonicalBirForm,
	isFilingDate,
	type BirDeadlineInput,
	type BirDeadlineResult,
} from "./bir-filing.js"

/** Reviewed source snapshot, not a live holiday/issuance feed. Never extrapolate a calendar year. */
export const ADJUSTMENT_VERSION = "ph-2025-2027-local-2026-11-06-v4"
export const EFPS_GROUPS = ["A", "B", "C", "D", "E"] as const
export type AdjustedDeadlineInput = BirDeadlineInput & {
	/** Optional holiday dates (YYYY-MM-DD) used as the default source; falls back to the built-in calendar when omitted. */
	nationalHolidays?: string[]
	efpsGroup?: (typeof EFPS_GROUPS)[number]
	/** Explicit preview location; never grants access or changes company registration. */
	locality?: LocalHolidayScope
	/** Preview assertion, not a persisted company setting. Relevant only to RMC 95-2026. */
	ebirFormsOutageAffected?: "yes" | "no" | "unknown"
}
export type DeadlineAdjustment = {
	kind: "efps_schedule" | "weekend" | "holiday" | "extension"
	appliesTo: "filing" | "payment"
	from: string
	to: string
	reason: string
	source: string
}
export type AdjustedDeadlineResult = Omit<BirDeadlineResult, "status"> & {
	status: "adjusted_calculated" | "needs_review" | "not_applicable"
	scheduledDueDate: string | null
	adjustedDueDate: string | null
	scheduledPaymentDueDate: string | null
	paymentDueDate: string | null
	adjustments: DeadlineAdjustment[]
	warnings: string[]
	calendarYears: number[]
	checkedThrough: string
	companyRdo: string | null
	locality: LocalHolidayScope | null
	localityLabel: string | null
}
const ROLLOVER =
	"https://web-services.bir.gov.ph/annual_reports/annual_report_2016/files/Revenue-Memorandum-Circulars-Links/RMC-No-65-2016.pdf"
const EFPS = "https://lawphil.net/administ/bir/rmc/rmc02_03.pdf"
const GROUP_SOURCE =
	"https://www.bir.gov.ph/bir-forms?datasetCode=3381&idTag=BIR1602Q&label=1602Q&tab=Payment%2FRemittance+Forms&type=TAB+LINK"
const PROCLAMATION = "https://lawphil.net/executive/proc/proc2025/proc_1006_2025.html"
const RMC12 = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2012-2026.pdf"
const RMC30 =
	"https://bir-cdn.bir.gov.ph/BIR/pdf/Bank%20Bulletin%20-%20Extension%20of%20AITR%20Duly%20Signed.pdf"
const RMC89 = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2089-2026_redacted.pdf"
const RMC95 = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.95-2026_redacted.pdf"
const RMC115 = "https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20115-2026%20redacted.pdf"
const PROCLAMATION_2025 =
	"https://www.officialgazette.gov.ph/downloads/2024/10oct/20241030-PROC-727-FRM.pdf"
const OFFICIAL_GAZETTE_2025 = "https://www.officialgazette.gov.ph/nationwide-holidays/2025"
const EID_FITR_2025 =
	"https://pco.gov.ph/news_releases/proclamation-no-839-declaring-tuesday-01-april-2025-a-regular-holiday-throughout-the-country-in-observance-of-eidl-fitr-feast-of-ramadhan"

// 2025 calendar sourced from Proclamation No. 727 and the Eid'l Fitr proclamation.
// February 25 (EDSA) was a special working day and is intentionally excluded.
export const NATIONAL_HOLIDAYS_2025 = [
	["2025-01-01", "New Year's Day", PROCLAMATION_2025],
	["2025-01-29", "Chinese New Year", PROCLAMATION_2025],
	["2025-04-01", "Eid'l Fitr", EID_FITR_2025],
	["2025-04-09", "Araw ng Kagitingan", PROCLAMATION_2025],
	["2025-04-17", "Maundy Thursday", PROCLAMATION_2025],
	["2025-04-18", "Good Friday", PROCLAMATION_2025],
	["2025-04-19", "Black Saturday", PROCLAMATION_2025],
	["2025-05-01", "Labor Day", PROCLAMATION_2025],
	["2025-05-12", "National and Local Elections", OFFICIAL_GAZETTE_2025],
	["2025-06-06", "Eidul Adha", OFFICIAL_GAZETTE_2025],
	["2025-06-12", "Independence Day", PROCLAMATION_2025],
	["2025-07-27", "Proclamation No. 729", OFFICIAL_GAZETTE_2025],
	["2025-08-21", "Ninoy Aquino Day", PROCLAMATION_2025],
	["2025-08-25", "National Heroes Day", PROCLAMATION_2025],
	["2025-10-31", "All Saints' Day Eve", PROCLAMATION_2025],
	["2025-11-01", "All Saints' Day", PROCLAMATION_2025],
	["2025-11-30", "Bonifacio Day", PROCLAMATION_2025],
	["2025-12-08", "Immaculate Conception", PROCLAMATION_2025],
	["2025-12-24", "Christmas Eve", PROCLAMATION_2025],
	["2025-12-25", "Christmas Day", PROCLAMATION_2025],
	["2025-12-30", "Rizal Day", PROCLAMATION_2025],
	["2025-12-31", "Last Day of the Year", PROCLAMATION_2025],
] as const

// Working holidays (e.g. February 25) are intentionally excluded.
export const NATIONAL_HOLIDAYS_2026 = [
	["2026-01-01", "New Year's Day", PROCLAMATION],
	["2026-02-17", "Chinese New Year", PROCLAMATION],
	["2026-03-20", "Eid'l Fitr", "https://poropointfreeport.gov.ph/new/eid-mubarak-2026/"],
	["2026-04-02", "Maundy Thursday", PROCLAMATION],
	["2026-04-03", "Good Friday", PROCLAMATION],
	["2026-04-04", "Black Saturday", PROCLAMATION],
	["2026-04-09", "Araw ng Kagitingan", PROCLAMATION],
	["2026-05-01", "Labor Day", PROCLAMATION],
	["2026-05-27", "Eid'l Adha", "https://www.prc.gov.ph/node/8978"],
	["2026-06-12", "Independence Day", PROCLAMATION],
	["2026-08-21", "Ninoy Aquino Day", PROCLAMATION],
	["2026-08-31", "National Heroes Day", PROCLAMATION],
	["2026-11-01", "All Saints' Day", PROCLAMATION],
	["2026-11-02", "All Souls' Day", PROCLAMATION],
	["2026-11-30", "Bonifacio Day", PROCLAMATION],
	["2026-12-08", "Immaculate Conception", PROCLAMATION],
	["2026-12-24", "Christmas Eve", PROCLAMATION],
	["2026-12-25", "Christmas Day", PROCLAMATION],
	["2026-12-30", "Rizal Day", PROCLAMATION],
	["2026-12-31", "Last Day of the Year", PROCLAMATION],
] as const

const PROCLAMATION_2027 = "https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/102791"
// Eid dates await separate proclamations. Do not substitute astronomical estimates.
export const NATIONAL_HOLIDAYS_2027 = [
	["2027-01-01", "New Year's Day", PROCLAMATION_2027],
	["2027-02-06", "Chinese New Year", PROCLAMATION_2027],
	["2027-03-25", "Maundy Thursday", PROCLAMATION_2027],
	["2027-03-26", "Good Friday", PROCLAMATION_2027],
	["2027-03-27", "Black Saturday", PROCLAMATION_2027],
	["2027-04-09", "Araw ng Kagitingan", PROCLAMATION_2027],
	["2027-05-01", "Labor Day", PROCLAMATION_2027],
	["2027-06-12", "Independence Day", PROCLAMATION_2027],
	["2027-08-21", "Ninoy Aquino Day", PROCLAMATION_2027],
	["2027-08-30", "National Heroes Day", PROCLAMATION_2027],
	["2027-11-01", "All Saints' Day", PROCLAMATION_2027],
	["2027-11-02", "All Souls' Day", PROCLAMATION_2027],
	["2027-11-30", "Bonifacio Day", PROCLAMATION_2027],
	["2027-12-08", "Immaculate Conception", PROCLAMATION_2027],
	["2027-12-24", "Christmas Eve", PROCLAMATION_2027],
	["2027-12-25", "Christmas Day", PROCLAMATION_2027],
	["2027-12-30", "Rizal Day", PROCLAMATION_2027],
	["2027-12-31", "Last Day of the Year", PROCLAMATION_2027],
] as const

// Explicit preview scopes; these are not inferred company settings or exhaustive local calendars.
export const LOCAL_HOLIDAY_SCOPES = [
	{
		id: "ncr",
		label: "National Capital Region (NCR)",
		coverage: "November 16–18, 2026 only (Proclamation 1447); city holidays need review",
	},
	{
		id: "quezon-city",
		label: "Quezon City, NCR",
		coverage: "Quezon Day (RA 6741) and November 16–18, 2026 (Proclamation 1447)",
	},
	{
		id: "quezon-province",
		label: "Quezon Province",
		coverage: "Province-wide Quezon Day only (RA 6741); municipality holidays need review",
	},
	{
		id: "aurora-province",
		label: "Aurora Province",
		coverage: "Province-wide Quezon Day only (RA 6741); municipality holidays need review",
	},
	{ id: "cebu-city", label: "Cebu City, Cebu", coverage: "Cebu City Charter Day (RA 7287)" },
	{
		id: "manila-city",
		label: "City of Manila, NCR",
		coverage: "June 24, 2026 (Proclamation 1320) and November 16–18, 2026 (Proclamation 1447)",
	},
] as const
export type LocalHolidayScope = (typeof LOCAL_HOLIDAY_SCOPES)[number]["id"]
export function isLocalHolidayScope(value: unknown): value is LocalHolidayScope {
	return typeof value === "string" && LOCAL_HOLIDAY_SCOPES.some(scope => scope.id === value)
}
function localHoliday(
	date: string,
	scope?: LocalHolidayScope
): readonly [string, string, string] | undefined {
	const year = Number(date.slice(0, 4)),
		day = date.slice(5)
	if (![2026, 2027].includes(year)) return undefined
	if (
		["ncr", "quezon-city", "manila-city"].includes(scope ?? "") &&
		["2026-11-16", "2026-11-17", "2026-11-18"].includes(date)
	)
		return [
			date,
			"NCR special non-working day (Proclamation 1447)",
			"https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/102893",
		]
	if (
		["quezon-city", "quezon-province", "aurora-province"].includes(scope ?? "") &&
		day === "08-19"
	)
		return [
			date,
			"Quezon Day — selected locality (RA 6741)",
			"https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/2034",
		]
	if (scope === "cebu-city" && day === "02-24")
		return [
			date,
			"Cebu City Charter Day (RA 7287)",
			"https://lawphil.net/statutes/repacts/ra1992/ra_7287_1992.html",
		]
	if (scope === "manila-city" && date === "2026-06-24")
		return [
			date,
			"Manila founding anniversary (Proclamation 1320)",
			"https://lawphil.net/executive/proc/proc2026/proc_1320_2026.html",
		]
	return undefined
}

const MONSOON_RDOS = new Set([
	"24",
	"26",
	"27",
	"28",
	"29",
	"30",
	"31",
	"32",
	"33",
	"34",
	"38",
	"39",
	"40",
	"41",
	"42",
	"43",
	"44",
	"45",
	"47",
	"48",
	"49",
	"50",
	"51",
	"52",
	"53B",
	"116",
	"125",
	"126",
	"121",
	"124",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"10",
	"12",
	"17A",
	"17B",
	"18",
	"19",
	"20",
	"21A",
	"21B",
	"21C",
	"25A",
	"25B",
	"46",
	"54A",
	"54B",
	"58",
	"59",
	"63",
	"37",
	"53A",
])
export function normalizeRdo(value: unknown): string | null {
	if (typeof value !== "string") return null
	const code = value.trim().toUpperCase()
	// Do not extract arbitrary digits from addresses or guess a split RDO (e.g. 25A vs 25B).
	if (!/^\d{1,3}[A-C]?$/.test(code)) return null
	const normalized = code.replace(/^0+(?=\d)/, "")
	const number = Number(normalized.replace(/[A-C]$/, ""))
	return number < 1 || number > 132 || ["17", "21", "23", "25", "53", "54"].includes(normalized)
		? null
		: normalized
}
const MONTHLY_WITHHOLDING = ["1601-C", "0619-E", "0619-F"]
const CORPORATE_ANNUAL = ["1702-RT", "1702-EX", "1702-MX"]
const ANNUAL_INCOME = ["1700", "1701", "1701A", "1701-MS", ...CORPORATE_ANNUAL]
const DAY_BY_GROUP = { A: 15, B: 14, C: 13, D: 12, E: 11 } as const
const isoDate = (year: number, month: number, day: number) =>
	new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
const nextDay = (value: string) => {
	const d = new Date(`${value}T00:00:00Z`)
	d.setUTCDate(d.getUTCDate() + 1)
	return d.toISOString().slice(0, 10)
}

/** National calendar only; null means the walk entered a year with no verified calendar. */
export function nextNationalBusinessDay(
	value: string,
	appliesTo: "filing" | "payment",
	adjustments: DeadlineAdjustment[],
	locality?: LocalHolidayScope,
	holidays?: readonly string[]
): string | null {
	if (locality !== undefined && !isLocalHolidayScope(locality))
		throw new Error("Select a supported local holiday scope.")
	if (!isFilingDate(value)) throw new Error("Enter a valid deadline date.")
	let current = value
	for (let count = 0; count < 31; count++) {
		if (!holidays && ![2025, 2026, 2027].includes(Number(current.slice(0, 4)))) return null
		const holiday = holidays?.includes(current)
			? ([current, "Public holiday (Nager.Date)", "https://nagerholidays.com"] as const)
			: holidays
				? localHoliday(current, locality)
				: (current.startsWith("2025-")
						? NATIONAL_HOLIDAYS_2025
						: current.startsWith("2026-")
							? NATIONAL_HOLIDAYS_2026
							: NATIONAL_HOLIDAYS_2027
				  ).find(row => row[0] === current) ?? localHoliday(current, locality)
		const weekday = new Date(`${current}T00:00:00Z`).getUTCDay()
		if (!holiday && weekday !== 0 && weekday !== 6) return current
		const next = nextDay(current)
		adjustments.push({
			kind: holiday ? "holiday" : "weekend",
			appliesTo,
			from: current,
			to: next,
			reason: holiday ? holiday[1] : "Weekend: move to the next business day (RMC 65-2016)",
			source: holiday ? holiday[2] : ROLLOVER,
		})
		current = next
	}
	throw new Error("Unable to resolve a business day within the calendar window.")
}

/** Company context must be supplied by the server, never copied from request query parameters. */
export function calculateAdjustedBirDeadline(
	input: AdjustedDeadlineInput,
	registrations: unknown,
	company: { rdoCode?: unknown } = {}
): AdjustedDeadlineResult {
	if (input.locality !== undefined && !isLocalHolidayScope(input.locality))
		throw new Error("Select a supported local holiday scope.")
	if (input.efpsGroup !== undefined && !EFPS_GROUPS.includes(input.efpsGroup))
		throw new Error("Select a valid eFPS industry group.")
	if (
		input.ebirFormsOutageAffected !== undefined &&
		!["yes", "no", "unknown"].includes(input.ebirFormsOutageAffected)
	)
		throw new Error("Select a valid outage applicability.")
	const code = canonicalBirForm(input.formType)
	const staggered = input.filingChannel === "efps" && MONTHLY_WITHHOLDING.includes(code ?? "")
	// Reuse all existing registration/start-date/period validation. Apply the eFPS schedule only afterwards.
	const base = calculateBirDeadline(
		{ ...input, filingChannel: staggered ? "non_efps" : input.filingChannel },
		registrations
	)
	const out: AdjustedDeadlineResult = {
		...base,
		status: base.status === "not_applicable" ? "not_applicable" : "needs_review",
		scheduledDueDate: null,
		adjustedDueDate: null,
		scheduledPaymentDueDate: null,
		paymentDueDate: null,
		adjustments: [],
		warnings: [],
		calendarYears: [2025, 2026, 2027],
		locality: input.locality ?? null,
		localityLabel: LOCAL_HOLIDAY_SCOPES.find(scope => scope.id === input.locality)?.label ?? null,
		checkedThrough: "2026-11-06",
		companyRdo: normalizeRdo(company.rdoCode),
		ruleVersion: ADJUSTMENT_VERSION,
	}
	if (!base.baseDueDate || !code) return out
	if (staggered && !input.efpsGroup) {
		out.explanation =
			"Select the company's verified eFPS industry group A-E. NGA or other special schedules require separate review."
		return out
	}
	let filing = base.baseDueDate
	let payment: string | null = null
	if (staggered && input.efpsGroup) {
		const y = Number(input.periodEnd.slice(0, 4)),
			m = Number(input.periodEnd.slice(5, 7)) - 1
		filing = isoDate(y, m + 1, DAY_BY_GROUP[input.efpsGroup])
		payment = isoDate(y, m + 1, code === "1601-C" && m === 11 ? 20 : 15)
		out.adjustments.push({
			kind: "efps_schedule",
			appliesTo: "filing",
			from: base.baseDueDate,
			to: filing,
			reason: `eFPS group ${input.efpsGroup}: day ${DAY_BY_GROUP[input.efpsGroup]} of the following month`,
			source: GROUP_SOURCE,
		})
		out.adjustments.push({
			kind: "efps_schedule",
			appliesTo: "payment",
			from: base.baseDueDate,
			to: payment,
			reason:
				code === "1601-C" && m === 11
					? "December compensation withholding: e-payment on January 20 (RMC 2-2003)"
					: "Monthly withholding: e-payment on the 15th, independently of filing group",
			source: EFPS,
		})
	}
	out.scheduledDueDate = filing
	out.scheduledPaymentDueDate = payment
	const unknownReasons = new Set<string>()
	const rdo = out.companyRdo
	const extend = (
		current: string,
		target: string,
		label: string,
		source: string,
		appliesTo: "filing" | "payment"
	) => {
		if (target > current) {
			out.adjustments.push({
				kind: "extension",
				appliesTo,
				from: current,
				to: target,
				reason: label,
				source,
			})
			return target
		}
		return current
	}
	const adjust = (scheduled: string, appliesTo: "filing" | "payment"): string | null => {
		let current = scheduled
		// Exact return periods prevent relief leaking into unrelated months/fiscal years.
		const basyang =
			((MONTHLY_WITHHOLDING.includes(code) ||
				code === "2000-DST" ||
				["2550Q", "2551Q"].includes(code)) &&
				input.periodEnd === "2026-01-31") ||
			(CORPORATE_ANNUAL.includes(code) && input.periodEnd === "2025-10-31")
		if (basyang && scheduled >= "2026-02-05" && scheduled <= "2026-02-26") {
			if (!rdo)
				unknownReasons.add("Company RDO is missing or ambiguous; check RMC 12-2026 applicability.")
			else if (rdo === "101")
				current = extend(current, "2026-02-27", "RMC 12-2026: RDO 101 relief", RMC12, appliesTo)
		}
		if (
			ANNUAL_INCOME.includes(code) &&
			input.periodStart === "2025-01-01" &&
			input.periodEnd === "2025-12-31" &&
			scheduled === "2026-04-15"
		)
			current = extend(
				current,
				"2026-05-15",
				"RMC 30-2026: calendar-year 2025 annual income return",
				RMC30,
				appliesTo
			)
		const monsoon =
			(MONTHLY_WITHHOLDING.includes(code) && input.periodEnd === "2026-07-31") ||
			(code === "1701Q" && input.periodEnd === "2026-06-30") ||
			(CORPORATE_ANNUAL.includes(code) && input.periodEnd === "2026-04-30")
		if (monsoon && scheduled >= "2026-08-10" && scheduled <= "2026-08-16") {
			const affectedRdo = rdo ? MONSOON_RDOS.has(rdo) : false
			const outage = input.filingChannel === "non_efps" && input.ebirFormsOutageAffected === "yes"
			if (affectedRdo) {
				current = extend(
					current,
					"2026-08-17",
					"RMC 89-2026: covered company RDO",
					RMC89,
					appliesTo
				)
				current = extend(
					current,
					"2026-08-18",
					"RMC 95-2026 supersedes the August 17 extension",
					RMC95,
					appliesTo
				)
			} else if (outage)
				current = extend(
					current,
					"2026-08-18",
					"RMC 95-2026: confirmed eBIRForms outage applicability",
					RMC95,
					appliesTo
				)
			else {
				if (!rdo)
					unknownReasons.add(
						"Company RDO is missing or ambiguous; check RMC 89/95-2026 applicability."
					)
				if (
					input.filingChannel === "non_efps" &&
					(!input.ebirFormsOutageAffected || input.ebirFormsOutageAffected === "unknown")
				)
					unknownReasons.add(
						"Confirm whether the August 2026 eBIRForms outage affected this filing (RMC 95-2026)."
					)
			}
		}
		let rolled = nextNationalBusinessDay(current, appliesTo, out.adjustments, input.locality, input.nationalHolidays)
		if (!rolled) {
			unknownReasons.add(
				"Holiday data is loaded for 2025-2027 only; no adjusted date is assigned outside those years."
			)
			return null
		}
		// The circular identifies the already weekend-adjusted October 26 deadline.
		if (
			input.filingChannel === "efps" &&
			["2550Q", "2551Q"].includes(code) &&
			input.periodEnd === "2026-09-30" &&
			rolled === "2026-10-26"
		) {
			rolled = extend(
				rolled,
				"2026-10-29",
				"RMC 115-2026: eFPS VAT/percentage-tax extension",
				RMC115,
				appliesTo
			)
			rolled = nextNationalBusinessDay(rolled, appliesTo, out.adjustments, input.locality, input.nationalHolidays)
		}
		return rolled
	}
	out.adjustedDueDate = adjust(filing, "filing")
	if (payment) out.paymentDueDate = adjust(payment, "payment")
	if (
		[filing, payment, out.adjustedDueDate, out.paymentDueDate].some(day => day?.startsWith("2027-"))
	)
		unknownReasons.add(
			"2027 calendar is provisional: Eidul Fitr and Eidul Adha await separate official proclamations."
		)
	out.warnings = [
		...unknownReasons,
		"National holidays, selected sourced local holidays and listed BIR extensions only. Other local holidays, taxpayer-specific rulings and later issuances require review.",
	]
	out.warnings.push(
		input.locality
			? `Local preview scope: ${
					LOCAL_HOLIDAY_SCOPES.find(scope => scope.id === input.locality)!.coverage
				}. Confirm applicability to the filing/payment location; this does not change the company address or RDO.`
			: "No local holiday scope selected. Only national holidays are applied; unlisted locations require review."
	)
	if (filing > out.checkedThrough || (payment && payment > out.checkedThrough))
		out.warnings.push(
			"Future deadline: later BIR issuances may change this result. This calendar is not a live update feed."
		)
	if (!payment)
		out.warnings.push(
			"This is the return-filing deadline; separate payment installments and attachment deadlines are not calculated."
		)
	out.status = unknownReasons.size || !out.adjustedDueDate ? "needs_review" : "adjusted_calculated"
	out.explanation =
		out.status === "needs_review"
			? "An adjusted preview is shown where possible, but missing coverage or applicability must be resolved."
			: "Automatically adjusted using declared national dates, selected sourced local holidays and applicable listed BIR extensions. Review coverage before treating the date as final."
	// finalDueDate deliberately stays null: the app does not yet have local-holiday/taxpayer-ruling coverage.
	return out
}
