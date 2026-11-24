import { Injectable, Logger } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { and, desc, eq, sql } from "drizzle-orm"

import { canonicalBirForm } from "@repo/contracts/bir-filing"
import { createDBClient } from "@repo/db/client"
import {
	companies,
	birFormRecords,
	birFilingReminders,
} from "@repo/db/schema"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"
import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { calculateAdjustedBirDeadline } from "@repo/contracts/bir-deadline-adjustments"
import { NotificationsService } from "../notifications/notifications.service"
import { NagerHolidaysService } from "./nager-holidays.service"
import {
	daysBetween,
	pickReminderTrigger,
	reminderStateForRecord,
	type ReminderTrigger,
	type FilingCadence,
} from "./bir-filing-reminders.rules"

// ---------------------------------------------------------------------------
// BIR EWT reminder scope
// ---------------------------------------------------------------------------

const EWT_FORMS = ["0619-E", "1601-EQ", "1604-E"] as const

type EwtFormType = (typeof EWT_FORMS)[number]

const EWT_FORM_CADENCE: Record<EwtFormType, FilingCadence> = {
	"0619-E": "monthly",
	"1601-EQ": "quarterly",
	"1604-E": "annual",
}

/** Reminder notifications open the matching BIR form workspace. */
const EWT_FORM_DEEP_LINK: Record<EwtFormType, string> = {
	"0619-E": "/accounting/bir-forms/0619-e",
	"1601-EQ": "/accounting/bir-forms/1601-eq",
	"1604-E": "/accounting/bir-forms/1604-e",
}

export type EwtReminderItem = {
	formType: EwtFormType
	periodKey: string
	periodStart: string
	periodEnd: string
	dueDate: string
	daysRemaining: number
	isFiled: boolean
	state: "open" | "satisfied" | "waived"
	snoozedUntil: string | null
	waivedReason: string | null
	sentTriggers: string[]
	lastNotifiedAt: string | null
}

export type EwtReminderList = {
	asOf: string
	items: EwtReminderItem[]
}

type ReminderRunSummary = {
	companies: number
	forms: number
	notifications: number
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function logger() {
	return new Logger("BirFilingReminderService")
}

function dateOnly(value: Date) {
	return value.toISOString().slice(0, 10)
}

function periodKeyMonthly(year: number, month: number) {
	return `${year}-${String(month).padStart(2, "0")}`
}

function periodKeyQuarterly(year: number, quarter: number) {
	return `${year}-Q${quarter}`
}

function periodKeyAnnual(year: number) {
	return String(year)
}

function startOfMonth(year: number, month: number) {
	return dateOnly(new Date(Date.UTC(year, month - 1, 1)))
}

function endOfMonth(year: number, month: number) {
	return dateOnly(new Date(Date.UTC(year, month, 0)))
}

function startOfQuarter(year: number, quarter: number) {
	const month = (quarter - 1) * 3 + 1
	return startOfMonth(year, month)
}

function endOfQuarter(year: number, quarter: number) {
	const month = quarter * 3
	return endOfMonth(year, month)
}

function startOfYear(year: number) {
	return startOfMonth(year, 1)
}

function endOfYear(year: number) {
	return endOfMonth(year, 12)
}

// Reminder due-date basis kept consistent with the reminder product rules.
// Holiday/weekend/extension adjustments are intentionally NOT applied here.
function reminderDueDateMonthly(year: number, month: number) {
	// 10th of the following month
	const next = month === 12 ? 1 : month + 1
	const nextYear = month === 12 ? year + 1 : year
	return dateOnly(new Date(Date.UTC(nextYear, next - 1, 10)))
}

function reminderDueDateQuarterly(year: number, quarter: number) {
	// last day of the month following the quarter
	const followMonth = quarter * 3 + 1
	const followYear = followMonth > 12 ? year + 1 : year
	const m = followMonth > 12 ? followMonth - 12 : followMonth
	return dateOnly(new Date(Date.UTC(followYear, m, 0)))
}

function reminderDueDateAnnual(year: number) {
	// March 1 of the following year
	return dateOnly(new Date(Date.UTC(year + 1, 2, 1)))
}

function reminderDueDate(form: EwtFormType, year: number, monthOrQuarter?: number) {
	if (form === "0619-E") {
		return reminderDueDateMonthly(year, monthOrQuarter!)
	}
	if (form === "1601-EQ") {
		return reminderDueDateQuarterly(year, monthOrQuarter!)
	}
	return reminderDueDateAnnual(year)
}

// ---------------------------------------------------------------------------
// Period selection
// ---------------------------------------------------------------------------

/**
 * The filing period the reminder ladder currently tracks for a form. The cron
 * and the read model both use this so a due date on screen always matches the
 * one that drives notifications.
 */
function ewtPeriodFor(
	form: EwtFormType,
	today: string,
): { key: string; start: string; end: string } | null {
	const now = new Date(today + "T00:00:00Z")
	const year = now.getUTCFullYear()
	const month = now.getUTCMonth() + 1

	if (form === "0619-E") {
		// 0619-E is filed only for the first two months of each quarter, so skip
		// when the just-completed period month is a quarter-end month.
		if ((month - 1) % 3 === 0) return null
		const periodMonth = month - 1
		return {
			key: periodKeyMonthly(year, periodMonth),
			start: startOfMonth(year, periodMonth),
			end: endOfMonth(year, periodMonth),
		}
	}

	if (form === "1601-EQ") {
		// Only the most recently completed quarter is tracked. In the first two
		// months of a quarter the previous quarter is still the latest complete one.
		const quarter = Math.floor((month - 1) / 3) + 1
		let targetQuarter = quarter - 1
		let targetYear = year
		if (targetQuarter < 1) {
			targetQuarter = 4
			targetYear = year - 1
		}
		return {
			key: periodKeyQuarterly(targetYear, targetQuarter),
			start: startOfQuarter(targetYear, targetQuarter),
			end: endOfQuarter(targetYear, targetQuarter),
		}
	}

	// Annual EWT applies to the previous calendar year.
	const targetYear = year - 1
	if (targetYear < 2000) return null
	return {
		key: periodKeyAnnual(targetYear),
		start: startOfYear(targetYear),
		end: endOfYear(targetYear),
	}
}

// ---------------------------------------------------------------------------
// Form-existence checks (non-voided only)
// ---------------------------------------------------------------------------

async function hasNonVoidedMonthly0619E(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	year: number,
	month: number,
) {
	const key = periodKeyMonthly(year, month)
	const [row] = await db
		.select({ status: birFormRecords.status, formType: birFormRecords.formType })
		.from(birFormRecords)
		.where(
			and(
				eq(birFormRecords.companyId, companyId),
				eq(birFormRecords.formType, "0619-E"),
				sql`${birFormRecords.periodStart} <= ${startOfMonth(year, month)}::date`,
				sql`${birFormRecords.periodEnd} >= ${endOfMonth(year, month)}::date`,
				// Only a submitted/filed return satisfies the obligation.
				sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`,
			),
		)
		.orderBy(desc(birFormRecords.updatedAt))
		.limit(1)
	return Boolean(row)
}

async function hasNonVoidedQuarterly1601EQ(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	year: number,
	quarter: number,
) {
	const key = periodKeyQuarterly(year, quarter)
	const [row] = await db
		.select({ status: birFormRecords.status, formType: birFormRecords.formType })
		.from(birFormRecords)
		.where(
			and(
				eq(birFormRecords.companyId, companyId),
				eq(birFormRecords.formType, "1601-EQ"),
				sql`${birFormRecords.periodStart} <= ${startOfQuarter(year, quarter)}::date`,
				sql`${birFormRecords.periodEnd} >= ${endOfQuarter(year, quarter)}::date`,
				// Only a submitted/filed return satisfies the obligation.
				sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`,
			),
		)
		.orderBy(desc(birFormRecords.updatedAt))
		.limit(1)
	return Boolean(row)
}

async function hasNonVoidedAnnual1604E(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	year: number,
) {
	const [row] = await db
		.select({ status: birFormRecords.status, formType: birFormRecords.formType })
		.from(birFormRecords)
		.where(
			and(
				eq(birFormRecords.companyId, companyId),
				eq(birFormRecords.formType, "1604-E"),
				sql`${birFormRecords.periodStart} <= ${startOfYear(year)}::date`,
				sql`${birFormRecords.periodEnd} >= ${endOfYear(year)}::date`,
				// Only a submitted/filed return satisfies the obligation.
				sql`lower(trim(${birFormRecords.status}::text)) in ('submitted', 'filed')`,
			),
		)
		.orderBy(desc(birFormRecords.updatedAt))
		.limit(1)
	return Boolean(row)
}

async function existingReminder(
	db: ReturnType<typeof createDBClient>,
	companyId: string,
	formType: string,
	periodKey: string,
) {
	const [row] = await db
		.select()
		.from(birFilingReminders)
		.where(
			and(
				eq(birFilingReminders.companyId, companyId),
				eq(birFilingReminders.formType, formType),
				eq(birFilingReminders.periodKey, periodKey),
			),
		)
		.limit(1)
	return row ?? null
}

// ---------------------------------------------------------------------------
// Notification content
// ---------------------------------------------------------------------------

function reminderTitle(
	form: EwtFormType,
	cadence: FilingCadence,
	trigger: ReminderTrigger,
) {
	if (trigger === "available") {
		return `BIR ${form} — period ended`
	}
	return `BIR ${form} — filing due soon`
}

function reminderMessage(
	form: EwtFormType,
	companyName: string,
	periodStart: string,
	periodEnd: string,
	dueDate: string,
	trigger: ReminderTrigger,
) {
	const period = `${periodStart} to ${periodEnd}`
	const due = dueDate

	if (trigger === "available") {
		return (
			`${companyName}: the ${periodLabel(form, periodStart, periodEnd)} has ended. ` +
				`Prepare and file BIR ${form} for ${period}. Filing is due on ${due}.`
		)
	}

	if (trigger === "due_10") {
		return (
			`${companyName}: BIR ${form} for ${period} is due on ${due}. ` +
				`File the return soon if you have not yet prepared it.`
		)
	}

	if (trigger === "due_3") {
		return (
			`${companyName}: BIR ${form} for ${period} is due in 3 days on ${due}. ` +
				`Prepare the return now if it is not ready.`
		)
	}

	if (trigger === "due_1") {
		return (
			`${companyName}: BIR ${form} for ${period} is due tomorrow on ${due}. ` +
				`File the return today if it is not yet submitted.`
		)
	}

	if (trigger === "due_day") {
		return (
			`${companyName}: today is the BIR ${form} filing due date for ${period}. ` +
				`File the return today if it is not yet submitted.`
		)
	}

	return `${companyName}: BIR ${form} reminder for ${period}, due ${due}.`
}

function periodLabel(
	form: EwtFormType,
	periodStart: string,
	periodEnd: string,
) {
	if (form === "0619-E") {
		const [y, m] = periodStart.split("-").map(Number)
		const month = new Date(Date.UTC(y!, m! - 1, 1)).toLocaleString("en-US", {
			month: "long",
		})
		return `${month} ${y}`
	}
	if (form === "1601-EQ") {
		const [y, q] = periodStart.split("-Q").map((v, i) =>
			i === 0 ? Number(v) : Number(v),
		)
		return `Q${q} ${y}`
	}
	return periodStart
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class BirFilingReminderService {
	private readonly db = createDBClient()
	private readonly log = logger()
	private evaluating = false

		constructor(
		private readonly notifications: NotificationsService,
		private readonly nagerHolidays?: NagerHolidaysService,
	) {}

	// Hourly: the rules dedupe every rung through sent_triggers and the identity
	// index makes a repeat run a no-op, so a missed run heals on the next tick.
	@Cron("0 * * * *", { name: "bir-filing-reminder", timeZone: "Asia/Manila" })
	async runHourlyEvaluation(): Promise<ReminderRunSummary | null> {
		if (!backgroundJobsEnabled()) {
			this.log.debug(
				"Background jobs are disabled; skipping BIR reminder evaluation.",
			)
			return null
		}
		// A tick that overruns the hour must not start a second pass over the same
		// rows; the next tick picks the work up instead.
		if (this.evaluating) {
			this.log.warn(
				"The previous BIR reminder evaluation is still running; skipping this tick.",
			)
			return null
		}

		this.evaluating = true
		const startedAt = Date.now()
		try {
			return await this.evaluateAll()
		} catch (error) {
			this.log.error("BIR filing reminder evaluation failed.", error as object)
			return null
		} finally {
			this.evaluating = false
			this.log.debug(
				`BIR reminder evaluation finished in ${Date.now() - startedAt} ms.`,
			)
		}
	}

	private async evaluateAll(): Promise<ReminderRunSummary> {
		const companiesWithRegistration = await this.companiesWithEwtForms()
		const summary: ReminderRunSummary = {
			companies: companiesWithRegistration.length,
			forms: 0,
			notifications: 0,
		}
		if (companiesWithRegistration.length === 0) {
			this.log.warn(
				"No company has a registered EWT form (0619-E, 1601-EQ, 1604-E); BIR reminders were not evaluated.",
			)
			return summary
		}
		for (const company of companiesWithRegistration) {
			try {
				const result = await this.evaluateCompany(company)
				summary.forms += result.evaluated
				summary.notifications += result.notified
			} catch (error) {
				this.log.error(
					`Failed to evaluate reminders for company ${company.id}.`,
					error as object,
				)
			}
		}
		this.log.log("BIR reminder evaluation finished.", summary)
		return summary
	}

	private async companiesWithEwtForms() {
		// Load all companies; registeredEwtForms() filters to those that actually
		// have at least one of the scoped EWT forms registered.
		const rows = await this.db.select().from(companies)

		const filtered: Array<
			Pick<
				typeof companies.$inferSelect,
				| "id"
				| "legalName"
				| "rdoCode"
				| "registeredTaxTypes"
			>
		> = []

		for (const row of rows) {
			const registeredForms = registeredEwtForms(row.registeredTaxTypes)
			if (registeredForms.length === 0) continue
			filtered.push({
				id: row.id,
				legalName: row.legalName ?? row.tradeName ?? "Company",
				rdoCode: row.rdoCode,
				registeredTaxTypes: row.registeredTaxTypes,
			})
		}

		return filtered
	}

	private async evaluateCompany(company: {
		id: string
		legalName: string
		rdoCode: string
		registeredTaxTypes: unknown
	}) {
		const registeredForms = registeredEwtForms(company.registeredTaxTypes)
		let evaluated = 0
		let notified = 0
		for (const form of registeredForms) {
			evaluated += 1
			if (await this.evaluateForm(company, form)) notified += 1
		}
		return { evaluated, notified }
	}

	private async evaluateForm(
		company: { id: string; legalName: string; rdoCode: string },
		form: EwtFormType,
	): Promise<boolean> {
		// Use Manila calendar date so "today" matches the cron's Manila schedule
		// (1:00 AM Manila = 5:00 PM UTC of the previous day).
		const today = philippineDateOnly(new Date())
		const period = ewtPeriodFor(form, today)
		if (!period) return false
		const dueDate = await this.adjustedReminderDueDate(
			form,
			period.start,
			period.end,
			company.rdoCode,
		)

		return this.ensureAndEvaluateReminder(
			company,
			form,
			period.key,
			period.start,
			period.end,
			dueDate,
			today,
		)
	}

	/**
	 * Computes the holiday/weekend/extension-adjusted statutory due date for a
	 * period, matching the form preview's calculation. Falls back to the plain
	 * calendar date if the adjusted deadline cannot be determined.
	 */
	private async adjustedReminderDueDate(
		form: EwtFormType,
		periodStart: string,
		periodEnd: string,
		rdoCode: string,
	): Promise<string> {
		try {
			const holidays = this.nagerHolidays
				? await this.nagerHolidays.getHolidayDates([
						Number(periodStart.slice(0, 4)),
						Number(periodStart.slice(0, 4)) + 1,
				  ])
				: null
			const result = calculateAdjustedBirDeadline(
				{
					formType: form,
					periodStart,
					periodEnd,
					filingChannel: "non_efps",
					nationalHolidays: holidays ?? undefined,
				},
				[{ formType: form, filingStartDate: periodStart }],
				{ rdoCode }
			)
			if (result.adjustedDueDate) return result.adjustedDueDate
		} catch {
			// Fall through to the plain calendar date.
		}
		// Fallback: parse year/month from periodStart.
		const [y, m] = periodStart.split("-").map(Number)
		if (form === "0619-E") return reminderDueDateMonthly(y!, m!)
		if (form === "1601-EQ") {
			const quarter = Math.ceil(m! / 3)
			return reminderDueDateQuarterly(y!, quarter)
		}
		return reminderDueDateAnnual(y!)
	}

	private async ensureAndEvaluateReminder(
		company: { id: string; legalName: string },
		form: EwtFormType,
		periodKey: string,
		periodStart: string,
		periodEnd: string,
		dueDate: string,
		today: string,
	): Promise<boolean> {
		const exists = await existingReminder(this.db, company.id, form, periodKey)
		const satisfied = await this.isFormSatisfied(form, company.id, periodStart, periodEnd)

		if (exists) {
			if (satisfied) {
				if (exists.state !== "satisfied") await this.markSatisfied(exists.id)
				return false
			}

			let storedState = exists.state
			let currentSent: readonly string[] = exists.sentTriggers ?? []
			if (storedState === "satisfied") {
				// The period no longer has a submitted/filed return (it was deleted or
				// voided). Reopen it and clear the sent rungs so the current rung can
				// notify again instead of the row staying muted forever.
				await this.reopenReminder(exists.id)
				storedState = "open"
				currentSent = []
			}

			const state = reminderStateForRecord(storedState)
			const trigger = pickReminderTrigger({
				periodEnd,
				dueDate,
				today,
				state,
				sentTriggers: currentSent,
				snoozedUntil: exists.snoozedUntil
					? dateOnly(exists.snoozedUntil)
					: null,
			})

			if (!trigger) return false

			if (!currentSent.includes(trigger)) {
				await this.sendReminder(
					company,
					form,
					periodStart,
					periodEnd,
					dueDate,
					trigger,
				)
				await this.recordSentTrigger(exists.id, trigger)
				return true
			}
			return false
		}

		// No reminder row yet. Create one only when there is something to notify.
		if (satisfied) return false

		const state = reminderStateForRecord(undefined)
		const trigger = pickReminderTrigger({
			periodEnd,
			dueDate,
			today,
			state,
			sentTriggers: [],
			snoozedUntil: null,
		})

		if (!trigger) return false

		const id = await this.createReminder(
			company.id,
			form,
			periodKey,
			periodStart,
			periodEnd,
			dueDate,
		)
		await this.sendReminder(
			company,
			form,
			periodStart,
			periodEnd,
			dueDate,
			trigger,
		)
		await this.recordSentTrigger(id, trigger)
		return true
	}

	private async isFormSatisfied(
		form: EwtFormType,
		companyId: string,
		periodStart: string,
		periodEnd: string,
	) {
		if (form === "0619-E") {
			const [y, m] = periodStart.split("-").map(Number)
			return hasNonVoidedMonthly0619E(this.db, companyId, y!, m!)
		}
		if (form === "1601-EQ") {
			const [y, q] = periodStart.split("-Q").map((v, i) =>
				i === 0 ? Number(v) : Number(v),
			)
			return hasNonVoidedQuarterly1601EQ(this.db, companyId, y!, q!)
		}
		const y = Number(periodStart.slice(0, 4))
		return hasNonVoidedAnnual1604E(this.db, companyId, y)
	}

	private async createReminder(
		companyId: string,
		form: EwtFormType,
		periodKey: string,
		periodStart: string,
		periodEnd: string,
		dueDate: string,
	) {
		const [created] = await this.db
			.insert(birFilingReminders)
			.values({
				companyId,
				formType: form,
				periodKey,
				periodStart: new Date(periodStart + "T00:00:00Z"),
				periodEnd: new Date(periodEnd + "T00:00:00Z"),
				dueDate: new Date(dueDate + "T00:00:00Z"),
			})
			.returning({ id: birFilingReminders.id })
		return created!.id
	}

	private async markSatisfied(id: number) {
		await this.db
			.update(birFilingReminders)
			.set({ state: "satisfied", lastEvaluatedAt: new Date() })
			.where(eq(birFilingReminders.id, id))
	}

	/** A satisfied period whose return is gone reopens at the current rung. */
	private async reopenReminder(id: number) {
		await this.db
			.update(birFilingReminders)
			.set({
				state: "open",
				sentTriggers: [],
				lastNotifiedAt: null,
				lastEvaluatedAt: new Date(),
			})
			.where(eq(birFilingReminders.id, id))
		this.log.log("BIR reminder reopened because the period is no longer filed.", {
			id,
		})
	}

	private async recordSentTrigger(id: number, trigger: ReminderTrigger) {
		await this.db
			.update(birFilingReminders)
			.set({
				sentTriggers: sql`array_append(${birFilingReminders.sentTriggers}, ${trigger})`,
				lastNotifiedAt: new Date(),
				lastEvaluatedAt: new Date(),
			})
			.where(eq(birFilingReminders.id, id))
	}

	private async sendReminder(
		company: { id: string; legalName: string },
		form: EwtFormType,
		periodStart: string,
		periodEnd: string,
		dueDate: string,
		trigger: ReminderTrigger,
	) {
		const cadence = EWT_FORM_CADENCE[form]
		const title = reminderTitle(form, cadence, trigger)
		const message = reminderMessage(
			form,
			company.legalName,
			periodStart,
			periodEnd,
			dueDate,
			trigger,
		)

		await this.notifications.publishSystem({
			title,
			message,
			audience: "all",
			deepLink: EWT_FORM_DEEP_LINK[form],
			context: {
				companyId: company.id,
				formType: form,
				periodStart,
				periodEnd,
				dueDate,
				trigger,
			},
		})
		this.log.log(
			"BIR reminder published.",
			{
				companyId: company.id,
				formType: form,
				periodStart,
				periodEnd,
				dueDate,
				trigger,
			},
		)
	}

	/**
	 * Read model for the BIR Forms due-soon notice. Due dates come from the same
	 * calculator the cron uses, so the strip and its notifications never disagree,
	 * and the reminder row only overlays snooze/waive/sent state.
	 */
	async listForCompany(
		companyId: string,
		asOf = philippineDateOnly(new Date()),
	): Promise<EwtReminderList> {
		const [company] = await this.db
			.select({
				id: companies.id,
				rdoCode: companies.rdoCode,
				registeredTaxTypes: companies.registeredTaxTypes,
			})
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) return { asOf, items: [] }

		const items: EwtReminderItem[] = []
		for (const form of registeredEwtForms(company.registeredTaxTypes)) {
			const period = ewtPeriodFor(form, asOf)
			if (!period) continue
			const dueDate = await this.adjustedReminderDueDate(
				form,
				period.start,
				period.end,
				company.rdoCode,
			)
			const isFiled = await this.isFormSatisfied(
				form,
				companyId,
				period.start,
				period.end,
			)
			const reminder = await existingReminder(this.db, companyId, form, period.key)
			items.push({
				formType: form,
				periodKey: period.key,
				periodStart: period.start,
				periodEnd: period.end,
				dueDate,
				daysRemaining: daysBetween(asOf, dueDate),
				isFiled,
				state: (reminder?.state as EwtReminderItem["state"]) ?? "open",
				snoozedUntil: reminder?.snoozedUntil
					? dateOnly(reminder.snoozedUntil)
					: null,
				waivedReason: reminder?.waivedReason ?? null,
				sentTriggers: reminder?.sentTriggers ?? [],
				lastNotifiedAt: reminder?.lastNotifiedAt
					? dateOnly(reminder.lastNotifiedAt)
					: null,
			})
		}
		items.sort((left, right) => left.dueDate.localeCompare(right.dueDate))
		return { asOf, items }
	}
}

// ---------------------------------------------------------------------------
// Registration helpers
// ---------------------------------------------------------------------------

type RegisteredEwtForm = EwtFormType

function registeredEwtForms(
	registeredTaxTypes: unknown,
): RegisteredEwtForm[] {
	if (!Array.isArray(registeredTaxTypes)) return []
	const seen = new Set<string>()
	const out: RegisteredEwtForm[] = []
	for (const row of registeredTaxTypes) {
		if (!row || typeof row !== "object") continue
		const candidate = canonicalBirForm(
			(typeof row === "object" && row !== null && "formType" in row
				? (row as Record<string, unknown>).formType
				: null) ?? null,
		)
		if (!candidate) continue
		if (!EWT_FORMS.includes(candidate as EwtFormType)) continue
		if (seen.has(candidate)) continue
		seen.add(candidate)
		out.push(candidate as EwtFormType)
	}
	return out
}
