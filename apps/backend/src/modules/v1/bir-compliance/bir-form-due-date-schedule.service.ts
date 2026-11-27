import { Injectable, Logger } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { birFormDueDateSchedules } from "@repo/db/schema"
import { philippineDateOnly } from "@/common/dates/philippine-business-date"

const EWT_FORMS = ["0619-E", "1601-EQ", "1604-E"] as const
type EwtFormType = (typeof EWT_FORMS)[number]

export type BirFormDueDateSchedule = {
	id: number
	companyId: string
	formType: string
	periodKey: string
	periodStart: string
	periodEnd: string
	scheduledDueDate: string
	createdById: string | null
	updatedById: string | null
	createdAt: string
	updatedAt: string
}

export type CreateScheduleInput = {
	formType: string
	periodKey: string
	periodStart: string
	periodEnd: string
	scheduledDueDate: string
}

export type UpdateScheduleInput = {
	scheduledDueDate: string
}

function isEwtForm(value: string): value is EwtFormType {
	return (EWT_FORMS as readonly string[]).includes(value)
}

function isValidDate(value: string) {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())
}

function isValidPeriodKey(formType: string, periodKey: string) {
	if (formType === "0619-E") return /^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey)
	if (formType === "1601-EQ") return /^\d{4}-Q[1-4]$/.test(periodKey)
	if (formType === "1604-E") return /^\d{4}$/.test(periodKey)
	return false
}

function toIsoDate(value: unknown) {
	if (value instanceof Date) return value.toISOString().slice(0, 10)
	return String(value).slice(0, 10)
}

@Injectable()
export class BirFormDueDateScheduleService {
	private readonly db = createDBClient()
	private readonly log = new Logger("BirFormDueDateScheduleService")

	async list(companyId: string): Promise<BirFormDueDateSchedule[]> {
		const rows = await this.db
			.select()
			.from(birFormDueDateSchedules)
			.where(eq(birFormDueDateSchedules.companyId, companyId))
		return rows.map(row => ({
			id: row.id,
			companyId: row.companyId,
			formType: row.formType,
			periodKey: row.periodKey,
			periodStart: toIsoDate(row.periodStart),
			periodEnd: toIsoDate(row.periodEnd),
			scheduledDueDate: toIsoDate(row.scheduledDueDate),
			createdById: row.createdById ?? null,
			updatedById: row.updatedById ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}))
	}

	async create(companyId: string, userId: string, input: CreateScheduleInput) {
		if (!isEwtForm(input.formType)) {
			throw new Error("Only EWT forms (0619-E, 1601-EQ, 1604-E) are supported.")
		}
		if (!isValidPeriodKey(input.formType, input.periodKey)) {
			throw new Error("Invalid period key. Use YYYY-MM for 0619-E, YYYY-QN for 1601-EQ, or YYYY for 1604-E.")
		}
		if (!isValidDate(input.periodStart) || !isValidDate(input.periodEnd) || !isValidDate(input.scheduledDueDate)) {
			throw new Error("Invalid date format. Use YYYY-MM-DD.")
		}
		const today = philippineDateOnly(new Date())
		if (input.scheduledDueDate < today) {
			throw new Error("Scheduled due date must be today or a future date.")
		}
		if (input.periodStart > input.periodEnd) {
			throw new Error("Period start must be on or before period end.")
		}
		const existing = await this.findByPeriod(companyId, input.formType, input.periodKey)
		if (existing) {
			throw new Error("A schedule already exists for that form and period.")
		}
		const [created] = await this.db
			.insert(birFormDueDateSchedules)
			.values({
				companyId,
				formType: input.formType,
				periodKey: input.periodKey,
				periodStart: new Date(`${input.periodStart}T00:00:00Z`),
				periodEnd: new Date(`${input.periodEnd}T00:00:00Z`),
				scheduledDueDate: new Date(`${input.scheduledDueDate}T00:00:00Z`),
				createdById: userId,
				updatedById: userId,
			})
			.returning({ id: birFormDueDateSchedules.id })
		return created!.id
	}

	async update(id: number, companyId: string, userId: string, input: UpdateScheduleInput) {
		if (!isValidDate(input.scheduledDueDate)) {
			throw new Error("Invalid date format. Use YYYY-MM-DD.")
		}
		const today = philippineDateOnly(new Date())
		if (input.scheduledDueDate < today) {
			throw new Error("Scheduled due date must be today or a future date.")
		}
		await this.db
			.update(birFormDueDateSchedules)
			.set({
				scheduledDueDate: new Date(`${input.scheduledDueDate}T00:00:00Z`),
				updatedById: userId,
				updatedAt: new Date(),
			})
			.where(and(eq(birFormDueDateSchedules.id, id), eq(birFormDueDateSchedules.companyId, companyId)))
	}

	async remove(id: number, companyId: string) {
		await this.db
			.delete(birFormDueDateSchedules)
			.where(and(eq(birFormDueDateSchedules.id, id), eq(birFormDueDateSchedules.companyId, companyId)))
	}

	async findByPeriod(companyId: string, formType: string, periodKey: string) {
		const [row] = await this.db
			.select()
			.from(birFormDueDateSchedules)
			.where(
				and(
					eq(birFormDueDateSchedules.companyId, companyId),
					eq(birFormDueDateSchedules.formType, formType),
					eq(birFormDueDateSchedules.periodKey, periodKey),
				),
			)
			.limit(1)
		if (!row) return null
		return toIsoDate(row.scheduledDueDate)
	}
}
