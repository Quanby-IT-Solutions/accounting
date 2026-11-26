import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Header,
	Param,
	Patch,
	Post,
	Query,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import {
	EFPS_GROUPS,
	isLocalHolidayScope,
	type AdjustedDeadlineInput,
} from "@repo/contracts/bir-deadline-adjustments"

import { assertPlatformAdministrator, requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { BirComplianceService } from "./bir-compliance.service"
import { BirFilingReminderService } from "./bir-filing-reminder.service"
import { BirFormDueDateScheduleService } from "./bir-form-due-date-schedule.service"

@Controller({ path: "bir-filing", version: "1" })
export class BirFilingController {
	constructor(
		private readonly service: BirComplianceService,
		private readonly remindersService: BirFilingReminderService,
		private readonly schedulesService: BirFormDueDateScheduleService,
	) {}
	@Get("deadline")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async deadline(@Query() query: Record<string, unknown>, @Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		for (const field of ["formType", "periodStart", "periodEnd"])
			if (typeof query[field] !== "string")
				throw new BadRequestException("Provide a form and return period.")
		const channel = query.filingChannel ?? "unknown"
		if (!["unknown", "non_efps", "efps"].includes(String(channel)) || typeof channel !== "string")
			throw new BadRequestException("Select a valid filing channel.")
		const locality = query.locality
		if (locality !== undefined && !isLocalHolidayScope(locality))
			throw new BadRequestException("Select a supported local holiday scope.")
		const group = query.efpsGroup
		if (
			group !== undefined &&
			(typeof group !== "string" ||
				!EFPS_GROUPS.includes(group as NonNullable<AdjustedDeadlineInput["efpsGroup"]>))
		)
			throw new BadRequestException("Select a valid eFPS industry group.")
		const outage = query.ebirFormsOutageAffected ?? "unknown"
		if (typeof outage !== "string" || !["yes", "no", "unknown"].includes(outage))
			throw new BadRequestException("Select a valid outage applicability.")
		const month = query.fiscalYearEndMonth === undefined ? 12 : Number(query.fiscalYearEndMonth)
		if (!Number.isInteger(month) || month < 1 || month > 12)
			throw new BadRequestException("Choose a valid year-end month.")
		return this.service.filingDeadline(
			{
				formType: query.formType as string,
				periodStart: query.periodStart as string,
				periodEnd: query.periodEnd as string,
				filingChannel: channel as "unknown" | "non_efps" | "efps",
				fiscalYearEndMonth: month,
				locality: locality as AdjustedDeadlineInput["locality"],
				efpsGroup: group as AdjustedDeadlineInput["efpsGroup"],
				ebirFormsOutageAffected: outage as AdjustedDeadlineInput["ebirFormsOutageAffected"],
			},
			session.user.id
		)
	}

	/** Company-scoped filing reminders for the BIR Forms due-soon notice. */
	@Get("reminders")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async reminders(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = await requireCompanyActor(session.user.id)
		return this.remindersService.listForCompany(actor.companyId)
	}

	/** Manual evaluation, restricted to platform administrators so it is safe to retry. */
	@Post("reminders/run")
	@Header("Cache-Control", "private, no-store")
	async runReminders(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		await assertPlatformAdministrator(session.user.id)
		return this.remindersService.runHourlyEvaluation()
	}

	/** List scheduled due-date overrides for the active company (EWT forms only). */
	@Get("due-date-schedules")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async listDueDateSchedules(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = await requireCompanyActor(session.user.id)
		return this.schedulesService.list(actor.companyId)
	}

	@Post("due-date-schedules")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async createDueDateSchedule(
		@Body() body: Record<string, unknown>,
		@Session() session: UserSession,
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = await requireCompanyActor(session.user.id)
		try {
			const id = await this.schedulesService.create(actor.companyId, session.user.id, {
				formType: String(body.formType ?? ""),
				periodKey: String(body.periodKey ?? ""),
				periodStart: String(body.periodStart ?? ""),
				periodEnd: String(body.periodEnd ?? ""),
				scheduledDueDate: String(body.scheduledDueDate ?? ""),
			})
			return { id }
		} catch (error) {
			throw new BadRequestException(
				error instanceof Error ? error.message : "Unable to create schedule.",
			)
		}
	}

	@Patch("due-date-schedules/:id")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async updateDueDateSchedule(
		@Param("id") id: string,
		@Body() body: Record<string, unknown>,
		@Session() session: UserSession,
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = await requireCompanyActor(session.user.id)
		try {
			await this.schedulesService.update(Number(id), actor.companyId, session.user.id, {
				scheduledDueDate: String(body.scheduledDueDate ?? ""),
			})
			return { ok: true }
		} catch (error) {
			throw new BadRequestException(
				error instanceof Error ? error.message : "Unable to update schedule.",
			)
		}
	}

	@Delete("due-date-schedules/:id")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/bir-forms")
	async deleteDueDateSchedule(@Param("id") id: string, @Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = await requireCompanyActor(session.user.id)
		await this.schedulesService.remove(Number(id), actor.companyId)
		return { ok: true }
	}
}
