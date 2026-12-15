import { and, eq } from "drizzle-orm"

import {
	APPLICANT_ONBOARDING_COLLECTION,
	APPLICANT_ONBOARDING_PATH,
} from "@repo/contracts/applicant-onboarding"
import type { DBClient } from "@repo/db/client"
import { accounts, gamPageCollections, sessions, users } from "@repo/db/schema"

export type GoogleLinkRefusal =
	"account_not_linked" | "account_suspended" | "account_locked" | "two_factor_required"

/**
 * Decides whether a verified Google email may sign in to the existing account with that
 * address, and makes the account safe to link. The caller must already know that Google
 * reports the email verified.
 *
 * - Verified accounts, and accounts an administrator provisioned for a company (they stay
 *   `emailVerified: false`), are linked as they are.
 * - An unverified public sign-up may have been registered by someone else, so Google's proof
 *   of ownership replaces it: the old password and sessions are removed first. The owner can
 *   set a new password through the reset link. Same provisioning rule as
 *   `UsersService.allowsEmailPasswordRecovery`.
 * - Accounts the session hook refuses anyway (suspended, locked, two-factor) are left alone.
 *
 * Returns why the account was refused, or null when it may be linked.
 */
export async function prepareGoogleAccountLink(
	db: Pick<DBClient, "transaction">,
	userId: string
): Promise<GoogleLinkRefusal | null> {
	return db.transaction(async tx => {
		const [user] = await tx
			.select({
				emailVerified: users.emailVerified,
				companyId: users.companyId,
				restrictedRedirectPath: users.restrictedRedirectPath,
				isSuspended: users.isSuspended,
				lockedAt: users.lockedAt,
				twoFactorEnabled: users.twoFactorEnabled,
			})
			.from(users)
			.where(eq(users.id, userId))
			.for("update")
		if (!user) return "account_not_linked"
		if (user.isSuspended) return "account_suspended"
		if (user.lockedAt) return "account_locked"
		if (user.twoFactorEnabled) return "two_factor_required"
		if (user.emailVerified) return null
		if (user.companyId && user.restrictedRedirectPath !== APPLICANT_ONBOARDING_PATH) {
			// The application also identifies public sign-ups after workspace approval.
			const [application] = await tx
				.select({ collectionKey: gamPageCollections.collectionKey })
				.from(gamPageCollections)
				.where(
					and(
						eq(gamPageCollections.moduleKey, APPLICANT_ONBOARDING_COLLECTION),
						eq(gamPageCollections.collectionKey, userId)
					)
				)
				.limit(1)
			if (!application) return null
		}
		// Verified in the same transaction, so a link that fails later can be retried and the
		// owner can still recover the account by email.
		await tx
			.update(users)
			.set({ emailVerified: true, updatedAt: new Date() })
			.where(eq(users.id, userId))
		await tx
			.delete(accounts)
			.where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
		await tx.delete(sessions).where(eq(sessions.userId, userId))
		return null
	})
}
