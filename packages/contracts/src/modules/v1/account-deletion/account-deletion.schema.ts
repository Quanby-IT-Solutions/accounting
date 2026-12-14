import { z } from "zod"

// ============================================================================
// SCHEMAS (ACC-5B)
// ============================================================================

/** The signed-in user confirms with their own email and current password. */
export const AccountDeletionRequestSchema = z.object({
	email: z.string().trim().email(),
	password: z.string().min(1),
})

/** The request is recorded: the login is closed and the records are kept (BIR retention). */
export const AccountDeletionResultSchema = z.object({
	status: z.literal("requested"),
})

// ============================================================================
// TYPES
// ============================================================================

export type AccountDeletionRequest = z.infer<typeof AccountDeletionRequestSchema>
export type AccountDeletionResult = z.infer<typeof AccountDeletionResultSchema>
