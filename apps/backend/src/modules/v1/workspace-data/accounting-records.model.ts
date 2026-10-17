import { randomUUID } from "node:crypto"
import { z } from "zod"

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
} as const

export type AccountingRecordModule = keyof typeof accountingRecordModules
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
	for (const field of definition.fields)
		fields[field] = z
			.string()
			.trim()
			.max(field === "notes" ? 8000 : 500)
			.default("")
	const result = z.object(fields).strict().parse(input) as Record<string, string>
	for (const field of definition.required) {
		if (!result[field]) throw new Error(`${field} is required.`)
	}
	if (module === "schedules" && result.dueDate) {
		const parsed = new Date(`${result.dueDate}T00:00:00.000Z`)
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(result.dueDate) ||
			!Number.isFinite(parsed.getTime()) ||
			parsed.toISOString().slice(0, 10) !== result.dueDate
		) {
			throw new Error("Due Date must be a valid calendar date.")
		}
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
