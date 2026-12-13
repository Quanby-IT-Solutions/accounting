import { randomUUID } from "node:crypto"
import { z } from "zod"

import { isAccountingScheduleType } from "@repo/contracts/accounting-schedule-types"

export const accountingRecordModules = {
	"schedules": {
		prefix: "SCH",
		capability: "accounting.financial_statements",
		fields: ["scheduleType", "period", "dueDate", "owner", "notes"],
		required: ["scheduleType", "period", "owner"],
		statuses: ["Draft", "Scheduled", "Completed", "Filed"],
	},
	"backup-disaster-recovery": {
		prefix: "BDR",
		capability: "compliance.backup_dr",
		fields: [
			"jobNo",
			"backupType",
			"storageTarget",
			"rpoRto",
			"started",
			"completed",
			"restoreResult",
			"notes",
		],
		required: ["jobNo"],
		statuses: ["Scheduled", "Completed", "Failed", "Reviewed"],
	},
	"time-sheets": {
		prefix: "TS",
		capability: "module.accounting.workflow-task-management",
		fields: ["employee", "period", "regularHours", "overtimeHours", "notes"],
		required: ["employee", "period"],
		statuses: ["Draft", "Submitted", "Approved", "Rejected"],
	},
	"payroll": {
		prefix: "PAY",
		capability: "module.accounting.treasury",
		fields: [
			"payrollPeriod",
			"payFrequency",
			"year",
			"month",
			"payPeriod",
			"payrollType",
			"employees",
			"grossPayroll",
			"deductions",
			"netPayroll",
			"payDate",
			"notes",
		],
		required: ["payrollPeriod"],
		statuses: ["Draft", "For Review", "Approved", "Posted"],
	},
} as const

export type AccountingRecordModule = keyof typeof accountingRecordModules
const payrollPlanningFields = new Set(["payFrequency", "year", "month", "payPeriod", "payrollType"])
export type SavedAccountingRecord = Record<string, string> & {
	id: string
	referenceNo: string
	status: string
	createdAt: string
	updatedAt: string
}

export function accountingRecordModule(value: string): AccountingRecordModule | null {
	return Object.hasOwn(accountingRecordModules, value) ? (value as AccountingRecordModule) : null
}

function assertCalendarDate(value: string, label: string) {
	const parsed = new Date(`${value}T00:00:00.000Z`)
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
		!Number.isFinite(parsed.getTime()) ||
		parsed.toISOString().slice(0, 10) !== value
	) {
		throw new Error(`${label} must be a valid calendar date.`)
	}
}

function nonnegativeDecimal(value: string | undefined, label: string, decimals: number) {
	const normalized = value || "0"
	const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`)
	const number = Number(normalized)
	if (!pattern.test(normalized) || !Number.isFinite(number) || number > 1_000_000_000_000) {
		throw new Error(
			`${label} must be a nonnegative number with at most ${decimals} decimal places.`
		)
	}
	return number
}

export function parseAccountingRecord(module: AccountingRecordModule, input: unknown) {
	const definition = accountingRecordModules[module]
	const fields: Record<string, z.ZodType> = {
		id: z.uuid().optional(),
		updatedAt: z.iso.datetime().optional(),
		status: z
			.string()
			.refine(
				value => (definition.statuses as readonly string[]).includes(value),
				"Choose a valid status."
			),
	}
	for (const field of definition.fields) {
		const schema = z
			.string()
			.trim()
			.max(field === "notes" ? 8000 : 500)
		fields[field] = payrollPlanningFields.has(field) ? schema.optional() : schema.default("")
	}
	const result = z.object(fields).strict().parse(input) as Record<string, string>
	for (const field of definition.required) {
		if (!result[field]) throw new Error(`${field} is required.`)
	}
	if (module === "schedules") {
		const scheduleType = result.scheduleType?.trim() ?? ""
		if (!isAccountingScheduleType(scheduleType)) {
			throw new Error(
				"Schedule Type must be one of the supported schedules available in the system."
			)
		}
		result.scheduleType = scheduleType
		if (result.dueDate) assertCalendarDate(result.dueDate, "Due Date")
	}
	if (module === "time-sheets") {
		result.regularHours = String(nonnegativeDecimal(result.regularHours, "Regular Hours", 4))
		result.overtimeHours = String(nonnegativeDecimal(result.overtimeHours, "Overtime Hours", 4))
	}
	if (module === "payroll") {
		const payrollMetadata = Array.from(payrollPlanningFields, field => result[field])
		if (payrollMetadata.some(value => value !== undefined)) {
			if (payrollMetadata.some(value => !value)) {
				throw new Error(
					"Pay frequency, year, month, pay period, and payroll type are all required for a payroll run."
				)
			}
			if (!["Monthly", "Semi-monthly", "Bi-weekly", "Weekly"].includes(result.payFrequency!)) {
				throw new Error("Choose a supported pay frequency.")
			}
			if (!["Regular", "Supplemental", "Final Pay", "Other"].includes(result.payrollType!)) {
				throw new Error("Choose a supported payroll type.")
			}
			const year = Number(result.year)
			const month = Number(result.month)
			if (!/^\d{4}$/.test(result.year!) || year < 1990 || year > 2100) {
				throw new Error("Year must be between 1990 and 2100.")
			}
			if (!/^\d{1,2}$/.test(result.month!) || month < 1 || month > 12) {
				throw new Error("Month must be between 1 and 12.")
			}
			if (result.payFrequency === "Monthly" && result.payPeriod !== "Full month") {
				throw new Error("Monthly payroll runs must use the full-month period.")
			}
			if (
				result.payFrequency === "Semi-monthly" &&
				!["First half", "Second half"].includes(result.payPeriod!)
			) {
				throw new Error("Semi-monthly payroll runs must use the first or second half of the month.")
			}
			if (["Weekly", "Bi-weekly"].includes(result.payFrequency!)) {
				const range = /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/.exec(result.payPeriod!)
				if (!range) throw new Error("Weekly and bi-weekly runs require a start and end date.")
				assertCalendarDate(range[1]!, "Period start")
				assertCalendarDate(range[2]!, "Period end")
				if (range[1]! > range[2]!) throw new Error("Period end must be on or after period start.")
				if (!range[1]!.startsWith(`${result.year}-${String(month).padStart(2, "0")}-`)) {
					throw new Error("The pay period start date must match the selected month and year.")
				}
				result.payrollPeriod = result.payPeriod!
			} else {
				const monthLabel = new Intl.DateTimeFormat("en", {
					month: "long",
					year: "numeric",
					timeZone: "UTC",
				}).format(new Date(Date.UTC(year, month - 1, 1)))
				result.payrollPeriod = `${monthLabel} · ${result.payPeriod}`
			}
		}
		const employees = nonnegativeDecimal(result.employees, "Employees", 4)
		if (!Number.isInteger(employees)) throw new Error("Employees must be a whole number.")
		result.employees = String(employees)
		const gross = nonnegativeDecimal(result.grossPayroll, "Gross Payroll", 2)
		const deductions = nonnegativeDecimal(result.deductions, "Deductions", 2)
		const net = nonnegativeDecimal(result.netPayroll, "Net Payroll", 2)
		if (Math.round(gross * 100) - Math.round(deductions * 100) !== Math.round(net * 100)) {
			throw new Error("Net Payroll must equal Gross Payroll minus Deductions.")
		}
		result.grossPayroll = gross.toFixed(2)
		result.deductions = deductions.toFixed(2)
		result.netPayroll = net.toFixed(2)
		if (result.payDate) assertCalendarDate(result.payDate, "Pay Date")
	}
	if (module === "backup-disaster-recovery" && result.status !== "Scheduled") {
		for (const field of ["started", "completed", "restoreResult"]) {
			if (!result[field] || /^(pending|scheduled|not performed)$/i.test(result[field]!))
				throw new Error(
					"Executed backup records require actual start, completion, and result evidence. Use Scheduled for a planned exercise."
				)
		}
	}
	return result
}

export function newAccountingRecord(
	module: AccountingRecordModule,
	fields: Record<string, string>,
	now = new Date()
): SavedAccountingRecord {
	const id = randomUUID()
	const year = new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(
		now
	)
	return {
		...fields,
		id,
		referenceNo: `${accountingRecordModules[module].prefix}-${year}-${id.slice(0, 8).toUpperCase()}`,
		createdAt: now.toISOString(),
		updatedAt: now.toISOString(),
	} as SavedAccountingRecord
}
