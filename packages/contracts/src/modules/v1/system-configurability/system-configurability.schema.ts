import { z } from "zod"

const DateTimeStringSchema = z.string()

export const SystemConfigEntrySchema = z.object({
	id: z.number(),
	configKey: z.string(),
	configValue: z.string().nullable(),
	configGroup: z.string().nullable(),
	label: z.string().nullable(),
	description: z.string().nullable(),
	updatedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListSystemConfigEntriesSchema = z.object({
	search: z.string().optional(),
	configGroup: z.string().optional(),
})

export const CreateSystemConfigEntrySchema = z.object({
	configKey: z.string().min(1),
	configValue: z.string().optional(),
	configGroup: z.string().optional(),
	label: z.string().optional(),
	description: z.string().optional(),
	updatedById: z.string().optional(),
})

export const UpdateSystemConfigEntrySchema = z.object({
	id: z.number(),
	configKey: z.string().min(1).optional(),
	configValue: z.string().nullable().optional(),
	configGroup: z.string().nullable().optional(),
	label: z.string().nullable().optional(),
	description: z.string().nullable().optional(),
	updatedById: z.string().nullable().optional(),
})

export const SystemConfigEntryIdSchema = z.object({
	id: z.number(),
})

export const ReferenceTableEntrySchema = z.object({
	id: z.number(),
	tableName: z.string(),
	entryCode: z.string(),
	entryLabel: z.string(),
	sortOrder: z.number().int(),
	isActive: z.boolean(),
	createdById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListReferenceTableEntriesSchema = z.object({
	tableName: z.string().optional(),
	search: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateReferenceTableEntrySchema = z.object({
	tableName: z.string().min(1),
	entryCode: z.string().min(1),
	entryLabel: z.string().min(1),
	sortOrder: z.number().int().optional(),
	isActive: z.boolean().optional(),
	createdById: z.string().optional(),
})

export const UpdateReferenceTableEntrySchema = z.object({
	id: z.number(),
	tableName: z.string().min(1).optional(),
	entryCode: z.string().min(1).optional(),
	entryLabel: z.string().min(1).optional(),
	sortOrder: z.number().int().optional(),
	isActive: z.boolean().optional(),
})

export const ReferenceTableEntryIdSchema = z.object({
	id: z.number(),
})
