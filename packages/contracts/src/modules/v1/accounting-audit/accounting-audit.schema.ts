import { z } from "zod"

export const AccountingAuditEventSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string().nullable(),
	branchId: z.number().int().positive().nullable(),
	userId: z.string().nullable(),
	userName: z.string().nullable(),
	action: z.string(),
	module: z.string(),
	entityName: z.string(),
	entityId: z.string().nullable(),
	activity: z.string(),
	oldValues: z.record(z.string(), z.unknown()).nullable(),
	newValues: z.record(z.string(), z.unknown()).nullable(),
	createdAt: z.string(),
	sourceHref: z.string().nullable(),
})

export const ListAccountingAuditEventsSchema = z.object({
	search: z.string().optional(),
	module: z.string().optional(),
	action: z.string().optional(),
	entityName: z.string().optional(),
	userId: z.string().optional(),
	branchId: z.number().int().positive().optional(),
	dateFrom: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	dateTo: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	limit: z.number().int().min(1).max(500).default(100),
})
