import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm"

import { calculateAdjustedBirDeadline } from "@repo/contracts/bir-deadline-adjustments"
import { findWithholdingAtc } from "@repo/contracts/expanding-withholding-tax"
import { BIR_COMPROMISE_MATRIX } from "@repo/contracts/src/penalties-for-late-filling"
import { createDBClient } from "@repo/db/client"
import { apSupplierInvoiceLines, apSupplierInvoices, birFormRecords, companies, ewtReturns } from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { NagerHolidaysService } from "./nager-holidays.service"
import { BirFormDueDateScheduleService } from "./bir-form-due-date-schedule.service"
import { requireCompanyActor } from "@/common/security/actor-policy"
import { cents, centsMoney, decimalUnits, roundDivide } from "./bir-compliance.rules"

type EwtFormType = "0619E" | "1601EQ" | "1604E"

export type EwtPreviewInput = {
	formType: EwtFormType
	taxableYear: number
	taxablePeriod: string
	// Set only when the BIR has issued a finding of willful neglect or fraud for this
	// return (transcribed from the assessment/letter). Drives the 50% surcharge rate.
	willfulNeglectOrFraud?: boolean
	// Optional statutory/filing due date (YYYY-MM-DD). 1601-EQ uses it as the
	// "as of" date for lateness and interest; 0619-E measures lateness as of today
	// and only uses the form's own after-period validation. Never overrides the
	// statutory deadline.
	dueDate?: string
}

type PeriodRange = {
	startDate: Date
	endDate: Date
}

type EligibleInvoice = {
	id: number
	supplierId: number | null
	invoiceNo: string
	invoiceDate: Date
	atc: string | null
	grossAmount: string
	taxAmount: string
	totalAmount: string
	lineId: number | null
	lineNo: number | null
	lineAtc: string | null
	lineTotal: string | null
	lineTaxAmount: string | null
}

type EwtDetail = {
	invoiceId: number
	supplierId: number | null
	invoiceNo: string
	invoiceDate: string
	atc: string
	atcDescription: string | null
	incomeAmount: number
	taxRate: number
	taxWithheld: number
}

@Injectable()
export class EwtService {
	private readonly db = createDBClient()
	constructor(
		private readonly nagerHolidays?: NagerHolidaysService,
		private readonly scheduleService?: BirFormDueDateScheduleService,
	) {}

	/**
	 * Main preview entry point.
	 */
	async preview(input: EwtPreviewInput, actorId: string) {
		this.validateInput(input)
		const actor = await this.authorizedActor(actorId)
		const companyId = actor.companyId

		switch (input.formType) {
			case "0619E":
				return this.preview0619E(input, actorId)

			case "1601EQ":
				return this.preview1601EQ(input, companyId)

			case "1604E":
				return this.preview1604E(input, companyId)

			default:
				throw new BadRequestException("Unsupported EWT form")
		}
	}

	// PREVIEW FORMS
	async preview0619E(input: EwtPreviewInput, actorId: string) {
		this.validateInput(input)
		const actor = await this.authorizedActor(actorId)
		try {
			return await this.build0619E(input, actor.companyId)
		} catch (error) {
			let cause: any = error
			for (let depth = 0; cause && depth < 5; depth++, cause = cause.cause) {
				if (cause.code === "42P01" || cause.code === "42703")
					throw new BadRequestException(
						"Expanded-withholding preview is unavailable because its storage schema is not installed. Existing BIR forms remain available."
					)
			}
			throw error
		}
	}

	async preview1601EQ(input: EwtPreviewInput, actorId: string) {
		this.validateInput(input)
		const actor = await this.authorizedActor(actorId)
		try {
			return await this.build1601EQ(input, actor.companyId)
		} catch (error) {
			let cause: any = error
			for (let depth = 0; cause && depth < 5; depth++, cause = cause.cause) {
				if (cause.code === "42P01" || cause.code === "42703")
					throw new BadRequestException(
						"Expanded-withholding preview is unavailable because its storage schema is not installed. Existing BIR forms remain available."
					)
			}
			throw error
		}
	}

	private async authorizedActor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (actor.branchId && !actor.isAdmin)
			throw new ForbiddenException(
				"Company-wide expanded-withholding preview requires an administrator or an accountant without a branch restriction."
			)
		return actor
	}

	private async build0619E(input: EwtPreviewInput, companyId: string) {
		const period = this.getPeriodRange(input.taxableYear, input.taxablePeriod, "0619E")

		// A month is amended only when a 0619-E for it was actually filed. A draft in
		// bir_form_records is work in progress, not a prior remittance: counting it
		// would zero the net remittance and drop the penalties saved on that draft.
		const monthOf = `${input.taxableYear}-${input.taxablePeriod}`
		const [filedForm] = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.companyId, companyId),
					eq(birFormRecords.formType, "0619-E"),
					sql`${birFormRecords.formData}->>'monthOf' = ${monthOf}`,
					sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`
				)
			)
			.orderBy(desc(birFormRecords.updatedAt))
			.limit(1)
		// Remittances recorded in the EWT ledger count as a prior filing too.
		const [filedReturn] = await this.db
			.select()
			.from(ewtReturns)
			.where(
				and(
					eq(ewtReturns.companyId, companyId),
					eq(ewtReturns.formType, "0619E"),
					eq(ewtReturns.taxableYear, input.taxableYear),
					eq(ewtReturns.taxablePeriod, input.taxablePeriod),
					isNotNull(ewtReturns.filingDate),
					sql`${ewtReturns.status} in ('filed', 'submitted', 'paid')`
				)
			)
			.orderBy(desc(ewtReturns.updatedAt))
			.limit(1)

				// Late filing: the return is late only once the statutory deadline (the 10th of
		// the following month, adjusted for weekends, holidays and extensions) has
		// passed. Filing on the due date itself is on time. When late, a compromise
		// penalty is computed on top of the normal withholding calculation.
				const baseDueDate = await this.get0619EFilingDueDate(input, period)
				const scheduledDueDate = this.scheduleService
					? await this.scheduleService.findByPeriod(
							companyId,
							"0619-E",
							`${input.taxableYear}-${input.taxablePeriod}`,
					  )
					: null
				const statutoryDueDate = scheduledDueDate ?? baseDueDate
		// The "as of" date drives lateness and interest. The 0619-E due-date field
		// is the statutory deadline shown on the form, not the filing date, so the
		// entered value only gates whether the period is valid for calculation.
		// Lateness is always measured as of today so any date after the period
		// produces the same timely-filled penalties.
		const asOfDate = philippineDateOnly(new Date())
		const filledLate = statutoryDueDate !== null && asOfDate > statutoryDueDate
		
		const invoices = await this.getEligibleInvoices(companyId, period)

		const details = await this.calculateWithholding(invoices)

		const summary = this.calculateTotals(details)

		const priorFilingId = filedForm?.id ?? filedReturn?.id ?? null
		const isAmended = priorFilingId !== null
		const totalTaxWithheld = summary.totalTaxWithheld
		// For an amended monthly return, the amount already remitted is the prior
		// filing's net remittance (its line 14 less its own line 15), not the gross
		// tax withheld, so a previous amendment is not credited a second time.
		const previouslyRemittedAmount = filedForm
			? Math.max(
					0,
					this.safeAmount(filedForm.formData?.amountOfRemittance) -
						this.safeAmount(filedForm.formData?.previouslyRemittedAmount)
				)
			: filedReturn
				? this.safeAmount(filedReturn.totalTaxWithheld)
				: 0
		const taxPaidPreviously = previouslyRemittedAmount
		const netTaxDue = Math.max(0, totalTaxWithheld - taxPaidPreviously)

		// Penalties apply only to late filings that carry tax due. A return with no
		// tax due has no penalty, so all four amounts stay null.
		const compromise = filledLate && netTaxDue > 0 ? this.getPenaltyAmount(netTaxDue) : null
		// Taxpayer size is read once and drives both the surcharge and interest rates.
		const taxpayerClassification =
			filledLate && netTaxDue > 0 ? await this.getTaxpayerClassification(companyId) : ""
		// Section 248(A)/(B) surcharge: 50% when a BIR finding of willful neglect or
		// fraud exists for this return, 10% for micro/small taxpayers, 25% otherwise.
		// Only accrues on a late return with tax due; interest stays separate.
		const surcharge = filledLate
			? this.getSurchargeAmount(
					netTaxDue,
					taxpayerClassification,
					input.willfulNeglectOrFraud === true
			  )
			: null
		// Section 249 interest: simple interest on the unpaid tax from the day after
		// the adjusted due date up to today (365-day year). 12% default, 6% for
		// micro/small taxpayers. Computed as an "as of today" estimate because a
		// draft has no payment date.
		const interest = filledLate
			? this.getInterestAmount(netTaxDue, taxpayerClassification, statutoryDueDate, asOfDate)
			: null
		// Total penalties = surcharge + interest + compromise (null when not late or
		// no tax due).
		const totalPenalties =
			filledLate && netTaxDue > 0
				? (surcharge ?? 0) + (interest ?? 0) + (compromise ?? 0)
				: null

		return {
			formType: "0619E" as const,
			taxableYear: input.taxableYear,
			taxablePeriod: input.taxablePeriod,
			periodStart: period.startDate,
			periodEnd: period.endDate,
			// The statutory deadline the form's due-date field should show. The UI
			// fills the field from this, so it never has to guess the adjustment.
			statutoryDueDate,
			isAmended,
			previousFiling:
				priorFilingId !== null ? { formId: Number(priorFilingId), taxPaidPreviously } : null,
			details,
			summary: {
				...summary,
				line14_totalTaxWithheld: totalTaxWithheld,
				line15_taxPaidPreviously: taxPaidPreviously,
				line16_netTaxDue: netTaxDue,
			},
			warnings: this.getWarnings(invoices),
			filledLate,
			compromise,
			surcharge,
			interest,
			totalPenalties,
		}
	}
	private async build1601EQ(input: EwtPreviewInput, companyId: string) {
		const period = this.getPeriodRange(input.taxableYear, input.taxablePeriod, "1601EQ")

		// Detect a previously saved (non-voided) 1601-EQ for this year+quarter so
		// this preview is treated as an amended filing, mirroring 0619-E.
		const yearStr = String(input.taxableYear)
		const quarterStr = input.taxablePeriod.replace("Q", "")
		const [existingRecord] = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.companyId, companyId),
					eq(birFormRecords.formType, "1601-EQ"),
					sql`${birFormRecords.formData}->>'year' = ${yearStr}`,
					sql`${birFormRecords.formData}->>'quarter' = ${quarterStr}`,
					// Only an actually submitted/filed quarterly return counts as a
					// prior filing; a draft is work in progress, not an amendment.
					sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`
				)
			)
			// The baseline is the return an examiner would compare against, so it
			// must not move when an export or a view refreshes updatedAt.
			.orderBy(sql`${birFormRecords.filedAt} desc nulls last`, desc(birFormRecords.id))
			.limit(1)

				const baseDueDate = await this.get1601EQFilingDueDate(input, period)
				const scheduledDueDate = this.scheduleService
					? await this.scheduleService.findByPeriod(
							companyId,
							"1601-EQ",
							`${input.taxableYear}-Q${input.taxablePeriod.replace("Q", "")}`,
					  )
					: null
				const statutoryDueDate = scheduledDueDate ?? baseDueDate

		// The due date is the statutory deadline for this quarter; lateness is
		// determined by today's date, not by anything the user types.
		const today = philippineDateOnly(new Date())
		const filledLate = statutoryDueDate !== null && today > statutoryDueDate

		const invoices = await this.getEligibleInvoices(companyId, period)
		const details = await this.calculateWithholding(invoices)
		const summary = this.calculateTotals(details)

		const isAmended = Boolean(existingRecord)

		// Carry the prior filing's total remittance into line 22 (Previously Filed
		// Return Remittance), mirroring 0619-E's amended handling.
		const priorForm = existingRecord?.formData as Record<string, unknown> | undefined
		const priorFirstMonthRemittance = this.safeAmount(priorForm?.firstMonthRemittance)
		const priorSecondMonthRemittance = this.safeAmount(priorForm?.secondMonthRemittance)
		const priorTotalRemittances = priorForm
			? priorFirstMonthRemittance +
			  priorSecondMonthRemittance +
			  this.safeAmount(priorForm.previouslyFiledRemittance) +
			  this.safeAmount(priorForm.previousQuarterOverRemittance) +
			  this.safeAmount(priorForm.otherPayments)
			: 0

		// Pull monthly 0619-E remittances for months 1 & 2 of the quarter.
		const quarter = Number(input.taxablePeriod.replace("Q", ""))
		const monthsInQuarter = [quarter * 3 - 2, quarter * 3 - 1] // e.g. Q1 -> [1,2]
		const year = input.taxableYear
		const monthStrings = monthsInQuarter.map(m => `${year}-${String(m).padStart(2, "0")}`)

		// The quarter's 3rd month has no monthly 0619-E form, so compute it the
		// same way the monthly preview does and persist it with the quarterly
		// return for the annual 1604-E to consume later.
		const thirdMonthPeriod = this.getPeriodRange(
			year,
			String(quarter * 3).padStart(2, "0"),
			"0619E"
		)
		const thirdMonthInvoices = await this.getEligibleInvoices(companyId, thirdMonthPeriod)
		const thirdMonthDetails = await this.calculateWithholding(thirdMonthInvoices)
		const thirdMonthSummary = this.calculateTotals(thirdMonthDetails)

		const monthlyRecords = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.companyId, companyId),
					eq(birFormRecords.formType, "0619-E"),
					// Only submitted/filed monthly returns count as remittances for the
					// quarterly calculation; drafts are work in progress, not payments.
					sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`
				)
			)
			.orderBy(desc(birFormRecords.updatedAt))

		// Keep only records whose monthOf matches one of the quarter's first two months.
		const monthSet = new Set(monthStrings)
		const filteredMonthlyRecords = monthlyRecords.filter(r => {
			const mo = r?.formData?.monthOf
			return typeof mo === "string" && monthSet.has(mo)
		})

		// The query already keeps only submitted/filed returns and orders them by
		// updatedAt descending, so the first record seen for a month is that
		// month's latest amendment and needs no status ranking.
		const byMonth = new Map<string, any>()
		for (const r of filteredMonthlyRecords) {
			const mo = r?.formData?.monthOf
			if (typeof mo !== "string" || byMonth.has(mo)) continue
			byMonth.set(mo, r)
		}

		const missingMonths: number[] = []
		const warnings: { invoiceId: number; invoiceNo: string; atc: string | null; reason: string }[] =
			this.getWarnings(invoices)

		let firstMonthRemittance = 0
		let secondMonthRemittance = 0
		const monthlyAmounts: { month: number; formId: number; amount: number }[] = []
		// Months the filed return already credits but whose 0619-E no longer exists.
		// The return falls back to its own stored line above, so the amounts do not
		// move; the quarter is left holding a remittance with no supporting 0619-E.
		const blockedMonths: number[] = []
		for (let i = 0; i < monthsInQuarter.length; i++) {
			const m = monthsInQuarter[i]!
			const mo = monthStrings[i]!
			const rec = byMonth.get(mo)
			// On an amendment, fall back to the prior return's own monthly lines
			// when the 0619-E record is no longer present.
			const amt = rec
				? this.safeAmount(rec.formData?.amountOfRemittance)
				: isAmended
					? i === 0
						? priorFirstMonthRemittance
						: priorSecondMonthRemittance
					: null
			if (amt === null) {
				missingMonths.push(m)
				continue
			}
			if (!rec && amt > 0) blockedMonths.push(m)
			if (rec) monthlyAmounts.push({ month: m, formId: Number(rec.id), amount: amt })
			if (i === 0) firstMonthRemittance = amt
			else secondMonthRemittance = amt
		}

		// A quarter's remittance lines come only from monthly 0619-E returns that
		// were actually submitted. A draft or a missing month is not a prior
		// remittance: carrying zero would overstate the tax still due, so the
		// quarterly return is not calculated at all until those months are filed.
		if (missingMonths.length > 0) {
			throw new BadRequestException(
				`File the 0619-E for ${missingMonths
					.map(m => `${year}-${String(m).padStart(2, "0")}`)
					.join(", ")} before preparing the 1601-EQ for Q${quarter} ${year}. Only submitted monthly returns count as remittances.`
			)
		}

		// The prior 1601-EQ already includes its own first/second month lines, so
		// carry only the remaining previously filed amount to avoid double-counting.
		const previouslyFiledRemittance = isAmended
			? Math.max(0, priorTotalRemittances - priorFirstMonthRemittance - priorSecondMonthRemittance)
			: 0

		const totalTaxWithheld = summary.totalTaxWithheld
		const taxPaidPreviously = firstMonthRemittance + secondMonthRemittance + previouslyFiledRemittance
		const netTaxDue = Math.max(0, totalTaxWithheld - taxPaidPreviously)

		const compromise = filledLate && netTaxDue > 0 ? this.getPenaltyAmount(netTaxDue) : null
		const taxpayerClassification =
			filledLate && netTaxDue > 0 ? await this.getTaxpayerClassification(companyId) : ""
		const surcharge = filledLate
			? this.getSurchargeAmount(netTaxDue, taxpayerClassification, input.willfulNeglectOrFraud === true)
			: null
		const interest = filledLate
			? this.getInterestAmount(netTaxDue, taxpayerClassification, statutoryDueDate, today)
			: null
		const totalPenalties =
			filledLate && netTaxDue > 0
				? (surcharge ?? 0) + (interest ?? 0) + (compromise ?? 0)
				: null

		// Compare only the lines the sources drive. Manual entries on the filed
		// return (previously filed remittance, prior-quarter over-remittance, other
		// payments) and time-dependent penalties are excluded so a correctly filed
		// return is never reported as amended.
		const priorRows = priorForm?.withholdingRows
		const priorRowsTaxWithheld = Array.isArray(priorRows)
			? (priorRows as Record<string, unknown>[]).reduce(
					(total, row) => total + this.safeAmount(row?.taxWithheld),
					0
			  )
			: 0
		const priorThirdMonthTaxWithheld = this.safeAmount(
			(priorForm?.thirdMonth as Record<string, unknown> | undefined)?.totalTaxWithheld
		)
		const amendsAmount = (left: number, right: number) =>
			Math.round(left * 100) !== Math.round(right * 100)
		const amendmentChanged =
			isAmended &&
			(amendsAmount(totalTaxWithheld, priorRowsTaxWithheld) ||
				amendsAmount(thirdMonthSummary.totalTaxWithheld, priorThirdMonthTaxWithheld) ||
				amendsAmount(firstMonthRemittance, priorFirstMonthRemittance) ||
				amendsAmount(secondMonthRemittance, priorSecondMonthRemittance))

		return {
			formType: "1601EQ" as const,
			taxableYear: input.taxableYear,
			taxablePeriod: input.taxablePeriod,
			periodStart: period.startDate,
			periodEnd: period.endDate,
			isAmended,
			previousFiling: existingRecord
				? { formId: Number(existingRecord.id), taxPaidPreviously }
				: null,
			details: this.aggregateWithholdingDetails(details),
			summary: {
				...summary,
				line14_totalTaxWithheld: totalTaxWithheld,
				line15_taxPaidPreviously: taxPaidPreviously,
				line16_netTaxDue: netTaxDue,
			},
			warnings,
			filledLate,
			compromise,
			surcharge,
			interest,
			totalPenalties,
			statutoryDueDate,
			firstMonthRemittance,
			secondMonthRemittance,
			previouslyFiledRemittance,
			// Derived, never stored: the quarter reads as blocked only while a
			// credited month has no 0619-E, and clears the moment a replacement is
			// submitted.
			amendment: {
				blockedMonths,
				changed: amendmentChanged,
				baselineFormId: existingRecord ? Number(existingRecord.id) : null,
			},
			thirdMonth: {
				periodStart: thirdMonthPeriod.startDate,
				periodEnd: thirdMonthPeriod.endDate,
				...thirdMonthSummary,
				details: this.aggregateWithholdingDetails(thirdMonthDetails),
			},
			missingMonthlyMonths: [] as number[],
	}
	}

	/**
	 * Statutory 0619-E filing deadline: the 10th of the month following the taxable
	 * period, moved to the next national business day and extended by the listed BIR
	 * issuances. The preview is a calculator, so it does not gate on Company Profile
	 * registrations; the period start stands in as the registered filing start.
	 */
	private async get0619EFilingDueDate(
		input: EwtPreviewInput,
		period: PeriodRange,
	): Promise<string | null> {
		// A month that closes a quarter is filed on the quarterly return, so no monthly
		// 0619-E deadline applies and no monthly compromise can accrue.
		if (Number(input.taxablePeriod) % 3 === 0) return null
		try {
			const periodStart = philippineDateOnly(period.startDate)
			const periodEnd = philippineDateOnly(period.endDate)
			const holidays = this.nagerHolidays
				? await this.nagerHolidays.getHolidayDates([
						Number(periodStart.slice(0, 4)),
						Number(periodStart.slice(0, 4)) + 1,
				  ])
				: null
			const result = calculateAdjustedBirDeadline(
				{
					formType: "0619-E",
					periodStart,
					periodEnd,
					filingChannel: "non_efps",
					nationalHolidays: holidays ?? undefined,
				},
				[{ formType: "0619-E", filingStartDate: periodStart }]
			)
			return result.adjustedDueDate
		} catch {
			// An undeterminable deadline must never invent a penalty.
			return null
		}
	}

	/**
	 * Statutory 1601-EQ filing deadline: the last day of the month following the
	 * taxable quarter, adjusted for weekends, holidays and extensions. Every
	 * quarter is a filing period, so there is no quarter-end short-circuit.
	 */
	private async get1601EQFilingDueDate(
		input: EwtPreviewInput,
		period: PeriodRange,
	): Promise<string | null> {
		try {
			const periodStart = philippineDateOnly(period.startDate)
			const periodEnd = philippineDateOnly(period.endDate)
			const holidays = this.nagerHolidays
				? await this.nagerHolidays.getHolidayDates([
						Number(periodStart.slice(0, 4)),
						Number(periodStart.slice(0, 4)) + 1,
				  ])
				: null
			const result = calculateAdjustedBirDeadline(
				{
					formType: "1601-EQ",
					periodStart,
					periodEnd,
					filingChannel: "non_efps",
					nationalHolidays: holidays ?? undefined,
				},
				[{ formType: "1601-EQ", filingStartDate: periodStart }]
			)
			return result.adjustedDueDate
		} catch {
			// An undeterminable deadline must never invent a penalty.
			return null
		}
	}

	private async getTaxpayerClassification(companyId: string) {
		const [company] = await this.db
			.select({ vatTaxpayerClassification: companies.vatTaxpayerClassification })
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)

		return company?.vatTaxpayerClassification ?? ""
	}

	/**
	 * Delinquency interest on the unpaid tax under Section 249 of the Tax Code.
	 * Simple interest at 12% per annum (6% for micro and small taxpayers under RR
	 * 6-2024), computed on the unpaid tax only, from the day after the adjusted
	 * due date up to and including the payment date, on a 365-day year. Interest
	 * runs on the tax, not on the surcharge or compromise penalty. A return with
	 * no tax due or filed on time carries no interest.
	 */
	private getInterestAmount(
		netTaxDue: number,
		taxpayerClassification: string,
		statutoryDueDate: string | null,
		asOfDate: string
	) {
		if (netTaxDue <= 0 || !statutoryDueDate) return null

		const dueMs = Date.parse(statutoryDueDate + "T00:00:00Z")
		const asOfMs = Date.parse(asOfDate + "T00:00:00Z")
		const daysLate = Math.floor((asOfMs - dueMs) / (1000 * 60 * 60 * 24))
		if (daysLate <= 0) return null

		const size = taxpayerClassification.trim().toLowerCase()
		const rateBasisPoints = size === "micro" || size === "small" ? 600n : 1200n

		return Number(
			centsMoney(
				roundDivide(
					cents(netTaxDue, "Net tax due") * rateBasisPoints * BigInt(daysLate),
					10000n * 365n
				)
			)
		)
	}

	/**
	 * Civil surcharge on the unpaid tax under Section 248 of the Tax Code. A BIR
	 * finding of willful neglect or fraud (Section 248(B)) carries 50% and replaces
	 * the Section 248(A) rate entirely. Otherwise RA 11976 (EOPT) Section 45 and
	 * RR 6-2024 reduce the 25% rate to 10% for micro and small taxpayers; every
	 * other or unverified taxpayer size keeps the statutory 25% because the
	 * reduction is an exception the taxpayer must establish. A return without tax
	 * due carries no surcharge.
	 */
	private getSurchargeAmount(
		netTaxDue: number,
		taxpayerClassification: string,
		willfulNeglectOrFraud: boolean
	) {
		if (netTaxDue <= 0) return null

		// A BIR finding of willful neglect or fraud carries 50% and replaces the
		// Section 248(A) rate; it is not stacked on top of it.
		const rateBasisPoints = willfulNeglectOrFraud
			? 5_000n
			: (taxpayerClassification.trim().toLowerCase() === "micro" ||
				  taxpayerClassification.trim().toLowerCase() === "small"
					? 1_000n
					: 2_500n)

		return Number(
			centsMoney(roundDivide(cents(netTaxDue, "Net tax due") * rateBasisPoints, 10_000n))
		)
	}

	async preview1604E(input: EwtPreviewInput, actorId: string) {
		const actor = await this.authorizedActor(actorId)
		const companyId = actor.companyId
		const period = this.getPeriodRange(input.taxableYear, input.taxablePeriod, "1604E")

		const invoices = await this.getEligibleInvoices(companyId, period)

		const details = await this.calculateWithholding(invoices)
		const totals = this.calculateTotals(details)

		// Pull the four quarterly 1601-EQ records for the year so the annual form
		// can consume their remittances and persisted 3rd-month data.
		const yearStr = String(input.taxableYear)
		const quarterlyRecords = await this.db
			.select()
			.from(birFormRecords)
			.where(
				and(
					eq(birFormRecords.companyId, companyId),
					eq(birFormRecords.formType, "1601-EQ"),
					sql`${birFormRecords.formData}->>'year' = ${yearStr}`,
					// Only submitted/filed quarterly returns feed Schedule 1 of the
					// annual form; drafts are work in progress, not filed remittances.
					sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`
				)
			)
			.orderBy(desc(birFormRecords.updatedAt))

		const byQuarter = new Map<string, any>()
		for (const r of quarterlyRecords) {
			const q = r?.formData?.quarter
			if (typeof q === "string" && !byQuarter.has(q)) byQuarter.set(q, r)
		}

		const quarterlyRemittances: any[] = []
		const missingQuarters: number[] = []
		for (let q = 1; q <= 4; q++) {
			const rec = byQuarter.get(String(q))
			if (!rec?.formData) {
				missingQuarters.push(q)
				quarterlyRemittances.push({
					quarter: q,
					hasRecord: false,
					firstMonthRemittance: 0,
					secondMonthRemittance: 0,
					previouslyFiledRemittance: 0,
					previousQuarterOverRemittance: 0,
					otherPayments: 0,
					totalRemittances: 0,
					penalties: 0,
					thirdMonth: null,
				})
				continue
			}
			const fd = rec.formData as Record<string, unknown>
			const firstMonthRemittance = this.safeAmount(fd.firstMonthRemittance)
			const secondMonthRemittance = this.safeAmount(fd.secondMonthRemittance)
			const previouslyFiledRemittance = this.safeAmount(fd.previouslyFiledRemittance)
			const previousQuarterOverRemittance = this.safeAmount(fd.previousQuarterOverRemittance)
			const otherPayments = this.safeAmount(fd.otherPayments)
			const totalRemittances =
				firstMonthRemittance +
				secondMonthRemittance +
				previouslyFiledRemittance +
				previousQuarterOverRemittance +
				otherPayments
			const penalties =
				this.safeAmount(fd.surcharge) +
				this.safeAmount(fd.interest) +
				this.safeAmount(fd.compromise)

			// Convert the saved (frontend-shaped) thirdMonth into the contract shape.
			const tm = fd.thirdMonth as Record<string, unknown> | undefined
			let thirdMonth: any = null
			if (tm && typeof tm === "object") {
				const period = typeof tm.period === "string" ? tm.period : ""
				const [y, m] = period.split("-")
				let periodStart: Date | null = null
				let periodEnd: Date | null = null
				if (y && m) {
					const yi = Number(y)
					const mi = Number(m)
					if (Number.isFinite(yi) && Number.isFinite(mi)) {
						periodStart = new Date(Date.UTC(yi, mi - 1, 1))
						periodEnd = new Date(Date.UTC(yi, mi, 0))
					}
				}
				const rows = Array.isArray(tm.rows) ? tm.rows : []
				const details = rows
					.map((r: any) => ({
						invoiceId: 0,
						supplierId: null,
						invoiceNo: "",
						invoiceDate: period ? `${period}-01` : "",
						atc: String(r?.atc ?? ""),
						atcDescription: null,
						incomeAmount: this.safeAmount(r?.taxBase),
						taxRate: this.safeAmount(r?.taxRate),
						taxWithheld: this.safeAmount(r?.taxWithheld),
					}))
					.filter((d: any) => d.atc || d.incomeAmount || d.taxWithheld)
				if (periodStart && periodEnd) {
					thirdMonth = {
						periodStart,
						periodEnd,
						totalInvoices: details.length,
						totalIncome: this.safeAmount(tm.totalIncome),
						totalTaxWithheld: this.safeAmount(tm.totalTaxWithheld),
						atcBreakdown: [],
						details,
					}
				}
			}

			// A submitted quarterly return always carries its 3rd-month figures;
			// a quarter without them has nothing to carry into the annual return.
			if (!thirdMonth) missingQuarters.push(q)

			quarterlyRemittances.push({
				quarter: q,
				hasRecord: true,
				firstMonthRemittance,
				secondMonthRemittance,
				previouslyFiledRemittance,
				previousQuarterOverRemittance,
				otherPayments,
				totalRemittances,
				penalties,
				thirdMonth,
			})
		}

		// Schedule 1 carries each quarter's filed 1601-EQ remittances, so the
		// annual return is only prepared once all four quarters are submitted.
		// Preparing it with a quarter missing would understate the tax withheld.
		if (missingQuarters.length > 0) {
			throw new BadRequestException(
				`File the 1601-EQ for ${[...new Set(missingQuarters)]
					.sort((a, b) => a - b)
					.map(q => `Q${q}`)
					.join(", ")} of ${yearStr} before preparing the 1604-E. Every quarter of the year must be submitted.`
			)
		}

		const warnings = this.getWarnings(invoices)

		return {
			formType: "1604E" as const,
			taxableYear: input.taxableYear,
			taxablePeriod: input.taxablePeriod,
			periodStart: period.startDate,
			periodEnd: period.endDate,
			quarterlyRemittances,
			missingQuarters: [] as number[],
			details,
			summary: {
				...totals,
				line14_totalTaxWithheld: totals.totalTaxWithheld,
				line15_taxPaidPreviously: 0,
				line16_netTaxDue: totals.totalTaxWithheld,
			},
			warnings,
		}
	}

	/** Coerces a stored form value (number or formatted string) into a safe amount. */
	private safeAmount(value: unknown): number {
		if (typeof value === "number") return Number.isFinite(value) ? value : 0
		if (typeof value === "string") {
			const parsed = Number(value.replace(/,/g, "").trim())
			return Number.isFinite(parsed) ? parsed : 0
		}
		return 0
	}

	private getPeriodRange(year: number, taxablePeriod: string, formType: EwtFormType): PeriodRange {
		let startMonth: number
		let endMonth: number

		switch (formType) {
			case "0619E": {
				if (!/^(0[1-9]|1[0-2])$/.test(taxablePeriod)) {
					throw new BadRequestException("Invalid monthly taxable period. Expected 01-12.")
				}

				startMonth = Number(taxablePeriod) - 1
				endMonth = startMonth + 1
				break
			}

			case "1601EQ": {
				const match = /^Q([1-4])$/.exec(taxablePeriod)

				if (!match) {
					throw new BadRequestException("Invalid quarterly taxable period. Expected Q1-Q4.")
				}

				startMonth = (Number(match[1]) - 1) * 3
				endMonth = startMonth + 3
				break
			}

			case "1604E": {
				if (taxablePeriod !== "ANNUAL") {
					throw new BadRequestException("Invalid annual taxable period. Expected ANNUAL.")
				}

				startMonth = 0
				endMonth = 12
				break
			}

			default:
				throw new BadRequestException("Unsupported EWT form")
		}

		const offset = 8 * 60 * 60 * 1000
		return {
			startDate: new Date(Date.UTC(year, startMonth, 1) - offset),
			endDate: new Date(Date.UTC(year, endMonth, 1) - offset - 1),
		}
	}

	/**
	 * Retrieves purchase invoices belonging to the company
	 * and falling within the requested period.
	 */
	private async getEligibleInvoices(
		companyId: string,
		period: PeriodRange
	): Promise<EligibleInvoice[]> {
		return this.db
			.select({
				id: apSupplierInvoices.id,
				supplierId: apSupplierInvoices.supplierId,
				invoiceNo: apSupplierInvoices.invoiceNo,
				invoiceDate: apSupplierInvoices.invoiceDate,
				// The invoice-level ATC is the legacy fallback when a line has none; the
				// line ATC is selected separately as lineAtc.
				atc: apSupplierInvoices.atc,
				// Reconcile against the recorded pre-VAT amount. A computed
				// unit_cost * quantity returns numeric scale 6 and is per line, so it
				// never matched an invoice-level base and could not pass cents().
				grossAmount: apSupplierInvoices.grossAmount,
				taxAmount: apSupplierInvoices.taxAmount,
				totalAmount: apSupplierInvoices.totalAmount,
				lineId: apSupplierInvoiceLines.id,
				lineNo: apSupplierInvoiceLines.lineNo,
				lineAtc: apSupplierInvoiceLines.atc,
				lineTotal: apSupplierInvoiceLines.lineTotal,
				lineTaxAmount: apSupplierInvoiceLines.taxAmount,
			})
			.from(apSupplierInvoices)
			.leftJoin(
				apSupplierInvoiceLines,
				eq(apSupplierInvoiceLines.supplierInvoiceId, apSupplierInvoices.id)
			)
			.where(
				and(
					eq(apSupplierInvoices.companyId, companyId),
					eq(apSupplierInvoices.postingStatus, "posted"),
					eq(apSupplierInvoices.approvalStatus, "approved"),
					isNotNull(apSupplierInvoices.journalEntryId),
					isNull(apSupplierInvoices.reversalJournalEntryId),
					gte(apSupplierInvoices.invoiceDate, period.startDate),
					lte(apSupplierInvoices.invoiceDate, period.endDate),
					// ATC is required: only fetch invoices that carry a non-empty ATC
					// either at the invoice (header/legacy) level or on at least one line.
					// Invoices with no ATC anywhere are excluded entirely so no
					// downstream logic or fetch runs against ATC-less data.
					sql`(
						(${apSupplierInvoices.atc} IS NOT NULL AND btrim(${apSupplierInvoices.atc}) <> '')
						OR EXISTS (
							SELECT 1 FROM purchase_invoice_line _l
							WHERE _l.supplier_invoice_id = ${apSupplierInvoices.id}
								AND _l.atc IS NOT NULL
								AND btrim(_l.atc) <> ''
						)
					)`
				)
			)
			.orderBy(apSupplierInvoices.invoiceDate, apSupplierInvoices.id, apSupplierInvoiceLines.lineNo)
	}

	// ATC Calculation logic
	private async calculateWithholding(invoices: EligibleInvoice[]): Promise<EwtDetail[]> {
		if (!invoices.length) return []

		const groups = new Map<string, { invoice: EligibleInvoice; atc: string; base: bigint }>()
		const invoicesById = new Map<number, EligibleInvoice[]>()
		for (const line of invoices) {
			const lines = invoicesById.get(line.id) ?? []
			lines.push(line)
			invoicesById.set(line.id, lines)
		}
		for (const lines of invoicesById.values()) {
			const first = lines[0]!
			// ATC is required: skip reconciliation/validation entirely for invoices
			// that carry no ATC anywhere, so no logic runs against ATC-less data.
			const hasAtc =
				(Boolean(first.atc && first.atc.trim()) ||
					lines.some(line => Boolean(line.lineAtc && line.lineAtc.trim())))
			if (!hasAtc) continue
			if (
				lines.some(
					line => line.lineId === null || line.lineTotal === null || line.lineTaxAmount === null
				)
			)
				throw new BadRequestException(
					`Invoice ${first.invoiceNo} has no recorded line amounts. Review its original purchase details before estimating withholding.`
				)
			let base = 0n,
				vat = 0n
			try {
				for (const line of lines) {
					const tax = cents(line.lineTaxAmount!),
						income = cents(line.lineTotal!) - tax
					if (tax < 0n || income < 0n) throw new Error("Negative purchase amount")
					base += income
					vat += tax
				}
				if (
					base !== cents(first.grossAmount) ||
					vat !== cents(first.taxAmount) ||
					base + vat !== cents(first.totalAmount)
				)
					throw new Error("Purchase amount mismatch")
			} catch {
				throw new BadRequestException(
					`Invoice ${first.invoiceNo} line amounts do not reconcile to its recorded pre-VAT amount, VAT and total. Review the purchase before estimating withholding.`
				)
			}
		}

		for (const invoice of invoices) {
			const atc = this.lineAtc(invoice)

			if (!atc) continue

			if (!findWithholdingAtc(atc)) continue
			const key = JSON.stringify([invoice.id, atc])
			const group = groups.get(key) ?? { invoice, atc, base: 0n }
			group.base += cents(invoice.lineTotal!) - cents(invoice.lineTaxAmount!)
			groups.set(key, group)
		}
		const details: EwtDetail[] = []
		for (const { invoice, atc, base } of groups.values()) {
			const atcRecord = findWithholdingAtc(atc)!
			const incomeAmount = Number(centsMoney(base))
			const taxRate = this.toRate(atcRecord.taxRate)

			details.push({
				invoiceId: invoice.id,
				supplierId: invoice.supplierId,
				invoiceNo: invoice.invoiceNo,
				invoiceDate: this.formatDate(invoice.invoiceDate),
				atc,
				atcDescription: atcRecord.natureOfPayment,
				incomeAmount,
				taxRate,
				taxWithheld: Number(centsMoney(roundDivide(base * decimalUnits(taxRate, 6), 1_000_000n))),
			})
		}

		return details
	}
	private lineAtc(invoice: EligibleInvoice) {
		return invoice.lineAtc?.trim().toUpperCase() || invoice.atc?.trim().toUpperCase() || ""
	}

	/**
	 * Groups annual EWT details by supplier/payee.
	 */
	private groupByPayee(details: EwtDetail[]) {
		const grouped = new Map<
			string,
			{
				supplierId: number | null
				totalIncome: number
				totalTaxWithheld: number
				details: EwtDetail[]
			}
		>()

		for (const detail of details) {
			const key =
				detail.supplierId !== null ? String(detail.supplierId) : `unknown:${detail.invoiceId}`

			const existing = grouped.get(key)

			if (existing) {
				existing.totalIncome += detail.incomeAmount
				existing.totalTaxWithheld += detail.taxWithheld
				existing.details.push(detail)
			} else {
				grouped.set(key, {
					supplierId: detail.supplierId,
					totalIncome: detail.incomeAmount,
					totalTaxWithheld: detail.taxWithheld,
					details: [detail],
				})
			}
		}

		return Array.from(grouped.values()).map(payee => ({
			...payee,
			totalIncome: this.roundAmount(payee.totalIncome),
			totalTaxWithheld: this.roundAmount(payee.totalTaxWithheld),
		}))
	}

	private getPenaltyAmount(taxDue: number): number | null {
		const isTaxDuePresent = taxDue > 0;
		
		// A return without tax due never incurs a compromise penalty.
		if (!isTaxDuePresent) return null

		const matrix = BIR_COMPROMISE_MATRIX.WITH_TAX_DUE
		const targetValue = taxDue

		for (const tier of matrix) {
			const exceedsMin = targetValue >= tier.minBracket;
			const doesNotExceedMax = tier.maxBracket === null || targetValue <= tier.maxBracket;

			if (exceedsMin && doesNotExceedMax) {
				return tier.penaltyAmount;
			}
		}

		return null;
	}
	/**
	 * Calculates overall income and withholding totals.
	 */
	private calculateTotals(details: EwtDetail[]) {
		const totalIncome = details.reduce((sum, detail) => sum + detail.incomeAmount, 0)

		const totalTaxWithheld = details.reduce((sum, detail) => sum + detail.taxWithheld, 0)

		const grouped = new Map<
			string,
			{
				atc: string
				description: string | null
				taxRate: number
				incomeAmount: number
				taxWithheld: number
				invoiceIds: Set<number>
			}
		>()

		for (const detail of details) {
			const existing = grouped.get(`${detail.atc}\u0000${detail.taxRate}`)

			if (existing) {
				existing.incomeAmount += detail.incomeAmount
				existing.taxWithheld += detail.taxWithheld
				existing.invoiceIds.add(detail.invoiceId)
			} else {
				grouped.set(`${detail.atc}\u0000${detail.taxRate}`, {
					atc: detail.atc,
					description: detail.atcDescription,
					taxRate: detail.taxRate,
					incomeAmount: detail.incomeAmount,
					taxWithheld: detail.taxWithheld,
					invoiceIds: new Set([detail.invoiceId]),
				})
			}
		}

		return {
			totalInvoices: new Set(details.map(detail => detail.invoiceId)).size,
			totalIncome: this.roundAmount(totalIncome),
			totalTaxWithheld: this.roundAmount(totalTaxWithheld),
			atcBreakdown: Array.from(grouped.values()).map(({ invoiceIds, ...group }) => ({
				...group,
				invoiceCount: invoiceIds.size,
				incomeAmount: this.roundAmount(group.incomeAmount),
				taxWithheld: this.roundAmount(group.taxWithheld),
			})),
		}
	}

	/**
	 * Dedupes withholding details that share an ATC code + tax rate into a single
	 * row, summing tax base (incomeAmount) and tax withheld. Details with the same
	 * ATC but different rates stay separate, per the 1601-EQ grouping rule.
	 */
	private aggregateWithholdingDetails(details: EwtDetail[]): EwtDetail[] {
		const grouped = new Map<string, EwtDetail>()
		for (const detail of details) {
			const key = `${detail.atc}\u0000${detail.taxRate}`
			const existing = grouped.get(key)
			if (existing) {
				existing.incomeAmount += detail.incomeAmount
				existing.taxWithheld += detail.taxWithheld
			} else {
				grouped.set(key, { ...detail })
			}
		}
		return Array.from(grouped.values())
	}

	/**
	 * Identifies invoices that weren't included in calculations.
	 */
	private getWarnings(invoices: EligibleInvoice[]) {
		return invoices
			.filter(invoice => !this.lineAtc(invoice) || !findWithholdingAtc(this.lineAtc(invoice)))
			.map(invoice => ({
				invoiceId: invoice.id,
				invoiceNo: invoice.invoiceNo,
				atc: this.lineAtc(invoice) || null,
				reason: `Line ${invoice.lineNo}: ${!this.lineAtc(invoice) ? "Missing ATC code" : "ATC code not found in reference table"}`,
			}))
	}

	private validateInput(input: EwtPreviewInput) {
		if (
			!Number.isInteger(input.taxableYear) ||
			input.taxableYear < 2000 ||
			input.taxableYear > 9999
		) {
			throw new BadRequestException("Invalid taxable year")
		}
	}

	private toRate(value: number | string): number {
		const rate = Number(value)

		if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
			throw new BadRequestException("Invalid ATC tax rate")
		}

		return rate
	}

	private roundAmount(value: number): number {
		return Math.round((value + Number.EPSILON) * 100) / 100
	}

	private formatDate(value: Date): string {
		return philippineDateOnly(value)
	}
}
