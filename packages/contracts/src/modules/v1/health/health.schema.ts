import { z } from "zod"

// ============================================================================
// SCHEMAS
// ============================================================================

const ServiceCheckSchema = z.object({
	status: z.string(),
	message: z.string().optional(),
})

export const HealthCheckSchema = z.object({
	status: z.string(),
	timestamp: z.string(),
	// Optional only so HEALTH_DETAILS=minimal (API-2) can omit them; full mode always sends them.
	uptime: z.number().optional(),
	version: z.string().optional(),
	environment: z.string().optional(),
	moduleSchema: z.enum(["ready", "upgrade_required", "unknown"]).optional(),
	checks: z.object({
		database: ServiceCheckSchema,
	}),
})

// ============================================================================
// TYPES
// ============================================================================

export type HealthCheck = z.infer<typeof HealthCheckSchema>
