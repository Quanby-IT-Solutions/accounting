import { z } from "zod"

const DateTimeStringSchema = z.string()
const AuthConfigSchema = z.record(z.string(), z.any())

export const IntegrationAuthMethodSchema = z.enum(["none", "api_key", "basic", "bearer", "oauth2"])

export const IntegrationConfigSchema = z.object({
	id: z.number(),
	systemName: z.string(),
	endpointUrl: z.string().url(),
	authMethod: IntegrationAuthMethodSchema,
	authConfig: AuthConfigSchema,
	lastSyncAt: DateTimeStringSchema.nullable(),
	lastSyncStatus: z.string().nullable(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListIntegrationConfigsSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateIntegrationConfigSchema = z.object({
	systemName: z.string().min(1),
	endpointUrl: z.string().url(),
	authMethod: IntegrationAuthMethodSchema,
	authConfig: AuthConfigSchema.optional(),
	isActive: z.boolean().optional(),
})

export const UpdateIntegrationConfigSchema = z.object({
	id: z.number(),
	systemName: z.string().min(1).optional(),
	endpointUrl: z.string().url().optional(),
	authMethod: IntegrationAuthMethodSchema.optional(),
	authConfig: AuthConfigSchema.optional(),
	isActive: z.boolean().optional(),
})

export const IntegrationConfigIdSchema = z.object({
	id: z.number(),
})

export const IntegrationConnectionTestResultSchema = z.object({
	integrationId: z.number(),
	systemName: z.string(),
	status: z.enum(["success", "failed"]),
	message: z.string(),
	checkedAt: DateTimeStringSchema,
	latencyMs: z.number().int().nonnegative(),
})

export const IntegrationApiLogSchema = z.object({
	id: z.number(),
	integrationId: z.number(),
	systemName: z.string(),
	calledAt: DateTimeStringSchema,
	direction: z.string(),
	statusCode: z.number().nullable(),
	payloadSummary: z.string().nullable(),
	durationMs: z.number().nullable(),
})

export const ListIntegrationApiLogsSchema = z.object({
	integrationId: z.number().optional(),
	search: z.string().optional(),
})
