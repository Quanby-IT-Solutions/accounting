import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm"

import { calculateAdjustedBirDeadline } from "@repo/contracts/bir-deadline-adjustments"
import { findWithholdingAtc } from "@repo/contracts/expanding-withholding-tax"
import { BIR_COMPROMISE_MATRIX } from "@repo/contracts/src/penalties-for-late-filling"
import { createDBClient } from "@repo/db/client"
import { apSupplierInvoiceLines, apSupplierInvoices, companies, ewtReturns } from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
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
	// Optional intended filing/payment date (YYYY-MM-DD). When provided it replaces
	// "today" as the "as of" date for lateness and interest; when omitted the
	// preview falls back to the current date. Never overrides the statutory deadline.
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

		const [existingReturn] = await this.db
			.select()
			.from(ewtReturns)
			.where(
				and(
					eq(ewtReturns.companyId, companyId),
					eq(ewtReturns.formType, "0619E"),
					eq(ewtReturns.taxableYear, input.taxableYear),
					eq(ewtReturns.taxablePeriod, input.taxablePeriod),
					isNotNull(ewtReturns.filingDate),
					sql`lower(trim(${ewtReturns.status})) in ('filed', 'submitted', 'paid')`
				)
			)
			.orderBy(desc(ewtReturns.createdAt))
			.limit(1)
		

				// Late filing: the return is late only once the statutory deadline (the 10th of
		// the following month, adjusted for weekends, holidays and extensions) has
		// passed. Filing on the due date itself is on time. When late, a compromise
		// penalty is computed on top of the normal withholding calculation.
		const statutoryDueDate = this.get0619EFilingDueDate(input, period)
		// The "as of" date drives lateness and interest. It is the user-entered
		// intended filing/payment date when provided (and within the valid range),
		// capped at today for future dates; otherwise it falls back to today.
		const today = philippineDateOnly(new Date())
		const periodStartStr = philippineDateOnly(period.startDate)
		let asOfDate = today
		if (input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
			if (input.dueDate >= periodStartStr && input.dueDate <= today) {
				asOfDate = input.dueDate
			}
			// Future dates cap to today; pre-period dates fall back to today.
		}
		const filledLate = statutoryDueDate !== null && asOfDate > statutoryDueDate
		
		const invoices = await this.getEligibleInvoices(companyId, period)

		const details = await this.calculateWithholding(invoices)

		const summary = this.calculateTotals(details)

		if (existingReturn)
			throw new BadRequestException(
				"A filed expanded-withholding return already exists for this period. Reconcile its actual tax remittances before calculating an amended net tax due; the return liability is not a payment."
			)

		const isAmended = false
		const totalTaxWithheld = summary.totalTaxWithheld
		const taxPaidPreviously = 0
		const netTaxDue = totalTaxWithheld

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
			isAmended,
			previousFiling: null,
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
	/**
	 * Statutory 0619-E filing deadline: the 10th of the month following the taxable
	 * period, moved to the next national business day and extended by the listed BIR
	 * issuances. The preview is a calculator, so it does not gate on Company Profile
	 * registrations; the period start stands in as the registered filing start.
	 */
	private get0619EFilingDueDate(input: EwtPreviewInput, period: PeriodRange): string | null {
		// A month that closes a quarter is filed on the quarterly return, so no monthly
		// 0619-E deadline applies and no monthly compromise can accrue.
		if (Number(input.taxablePeriod) % 3 === 0) return null
		try {
			const result = calculateAdjustedBirDeadline(
				{
					formType: "0619-E",
					periodStart: philippineDateOnly(period.startDate),
					periodEnd: philippineDateOnly(period.endDate),
					filingChannel: "non_efps",
				},
				[{ formType: "0619-E", filingStartDate: philippineDateOnly(period.startDate) }]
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

	private async preview1601EQ(input: EwtPreviewInput, companyId: string) {
		const period = this.getPeriodRange(input.taxableYear, input.taxablePeriod, "1601EQ")

		const invoices = await this.getEligibleInvoices(companyId, period)

		const details = await this.calculateWithholding(invoices)

		return {
			formType: "1601EQ",
			taxableYear: input.taxableYear,
			taxablePeriod: input.taxablePeriod,
			periodStart: period.startDate,
			periodEnd: period.endDate,
			details,
			summary: this.calculateTotals(details),
			warnings: this.getWarnings(invoices),
		}
	}
	private async preview1604E(input: EwtPreviewInput, companyId: string) {
		const period = this.getPeriodRange(input.taxableYear, input.taxablePeriod, "1604E")

		const invoices = await this.getEligibleInvoices(companyId, period)

		const details = await this.calculateWithholding(invoices)

		return {
			formType: "1604E",
			taxableYear: input.taxableYear,
			taxablePeriod: input.taxablePeriod,
			periodStart: period.startDate,
			periodEnd: period.endDate,
			payees: this.groupByPayee(details),
			summary: this.calculateTotals(details),
			warnings: this.getWarnings(invoices),
		}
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
					lte(apSupplierInvoices.invoiceDate, period.endDate)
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
			const existing = grouped.get(detail.atc)

			if (existing) {
				existing.incomeAmount += detail.incomeAmount
				existing.taxWithheld += detail.taxWithheld
				existing.invoiceIds.add(detail.invoiceId)
			} else {
				grouped.set(detail.atc, {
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
