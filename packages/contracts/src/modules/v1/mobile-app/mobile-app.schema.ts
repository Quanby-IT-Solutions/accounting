import { z } from "zod"

// ============================================================================
// SCHEMAS (REL-7, REL-8)
// ============================================================================

/** A store build version: major.minor.patch, digits only. */
export const AppVersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/)

/** The oldest build each platform may write with; null means every build is allowed. */
export const MobileMinVersionSchema = z.object({
	android: AppVersionSchema.nullable(),
	ios: AppVersionSchema.nullable(),
})

export const MobileAppInfoSchema = z.object({
	softwareName: z.string(),
	softwareVersion: z.string(),
	softwareVersionLabel: z.string(),
	minVersion: MobileMinVersionSchema,
})

// ============================================================================
// TYPES
// ============================================================================

export type MobileMinVersion = z.infer<typeof MobileMinVersionSchema>
export type MobileAppInfo = z.infer<typeof MobileAppInfoSchema>
