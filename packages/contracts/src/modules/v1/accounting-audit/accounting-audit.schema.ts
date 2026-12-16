import { z } from "zod"

export const AccountingAuditEventSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string().nullable(),
	branchId: z.number().int().positive().nullable(),
	userId: z.string().nullable(),
	userName: z.string().nullable(),
	userRole: z.string().nullable(),
	action: z.string(),
	module: z.string(),
	entityName: z.string(),
	entityId: z.string().nullable(),
	activity: z.string(),
	oldValues: z.record(z.string(), z.unknown()).nullable(),
	newValues: z.record(z.string(), z.unknown()).nullable(),
	ipAddress: z.string().nullable(),
	userAgent: z.string().nullable(),
	terminalId: z.number().int().positive().nullable(),
	reference: z.string().nullable(),
	createdAt: z.string(),
	sourceHref: z.string().nullable(),
	/** audit_log rows were inserted by the application; record rows are read from source documents. */
	origin: z.enum(["audit_log", "record"]),
})

export const ListAccountingAuditEventsSchema = z.object({
	search: z.string().optional(),
	module: z.string().optional(),
	action: z.string().optional(),
	entityName: z.string().optional(),
	userId: z.string().optional(),
	role: z.string().optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	reference: z.string().optional(),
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

/** RON-364: the most recent events one paged read covers, the same as one CSV export. */
export const ACCOUNTING_AUDIT_PAGE_WINDOW = 2_000
export const ACCOUNTING_AUDIT_PAGE_MAX_LIMIT = 500

/** RON-364: a page of the workspace's events. The branch comes from the verified workspace. */
export const PageAccountingAuditEventsSchema = z
	.object({
		limit: z.coerce.number().int().min(1).max(ACCOUNTING_AUDIT_PAGE_MAX_LIMIT).default(50),
		offset: z.coerce.number().int().min(0).max(ACCOUNTING_AUDIT_PAGE_WINDOW).default(0),
	})
	.strict()

export const AccountingAuditPageSchema = z.object({
	rows: z
		.array(
			AccountingAuditEventSchema.extend({
				/** The sales invoice the event's record belongs to, when there is one. */
				sourceInvoiceId: z.number().int().positive().nullable(),
			})
		)
		.max(ACCOUNTING_AUDIT_PAGE_MAX_LIMIT),
	total: z.number().int().nonnegative(),
	/** True when the window is full, so older events exist that are not counted. */
	truncated: z.boolean(),
	limit: z.number().int().positive().max(ACCOUNTING_AUDIT_PAGE_MAX_LIMIT),
	offset: z.number().int().nonnegative(),
})

export const GetAccountingAuditEventSchema = z.object({
	id: z.number().int().positive(),
})

export const ExportAccountingAuditEventsSchema = ListAccountingAuditEventsSchema.omit({
	limit: true,
}).extend({
	limit: z.number().int().min(1).max(2_000).default(2_000),
})

export const AccountingAuditExportSchema = z.object({
	fileName: z.string(),
	content: z.string(),
	mimeType: z.literal("text/csv;charset=utf-8"),
	generatedAt: z.string(),
	recordCount: z.number().int().nonnegative(),
})

export const RecordAccountingAuditOutputSchema = z.object({
	filters: ExportAccountingAuditEventsSchema,
	format: z.enum(["print", "pdf"]),
	recordCount: z.number().int().nonnegative(),
})
