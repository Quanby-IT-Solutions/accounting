import { z } from "zod"

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const EJournalExportInputSchema = z.object({
	periodStart: DateSchema,
	periodEnd: DateSchema,
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
})

export const EJournalValidationIssueSchema = z.object({
	code: z.string(),
	recordType: z.string(),
	recordId: z.string(),
	message: z.string(),
})

export const EJournalPreviewSchema = z.object({
	layoutVersion: z.literal("EJOURNAL-TXT-1.0-DRAFT"),
	periodStart: DateSchema,
	periodEnd: DateSchema,
	sourceCount: z.number().int().nonnegative(),
	journalLineCount: z.number().int().nonnegative(),
	checksum: z.string().nullable(),
	fileName: z.string().nullable(),
	issues: z.array(EJournalValidationIssueSchema),
})

export const EJournalManifestSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	terminalId: z.number().int().positive().nullable(),
	periodStart: DateSchema,
	periodEnd: DateSchema,
	layoutVersion: z.literal("EJOURNAL-TXT-1.0-DRAFT"),
	filters: z.record(z.string(), z.unknown()),
	sourceCount: z.number().int().nonnegative(),
	journalLineCount: z.number().int().nonnegative(),
	checksum: z.string(),
	fileName: z.string(),
	generatedById: z.string().nullable(),
	generatedAt: z.string(),
})

export const EJournalExportResultSchema = z.object({
	manifest: EJournalManifestSchema,
	content: z.string(),
	mimeType: z.literal("text/plain;charset=utf-8"),
})

export const ListEJournalManifestsSchema = z.object({
	limit: z.number().int().min(1).max(100).optional(),
})
