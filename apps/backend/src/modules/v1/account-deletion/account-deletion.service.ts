import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	HttpStatus,
	Injectable,
	Logger,
	UnauthorizedException,
} from "@nestjs/common"
import { and, eq, isNull, ne, sql } from "drizzle-orm"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { accounts, securityEvents, sessions, userEsigns, users } from "@repo/db/schema"

import { EmailService } from "../users/email.service"
import { buildAccountDeletionRequestedEmailTemplate } from "../users/email/templates/account-deletion-requested-email.template"
import { UsersService } from "../users/users.service"

const logger = new Logger("AccountDeletionService")

/** The contract input (`v1.accountDeletion.request`), already parsed by oRPC. */
type AccountDeletionRequest = { email: string; password: string }

/** ACC-5B: at most 5 requests per user in 15 minutes (the sixth answers 429). */
export const ACCOUNT_DELETION_LIMIT = 5
export const ACCOUNT_DELETION_WINDOW_MS = 15 * 60 * 1000

export const LAST_ADMINISTRATOR_MESSAGE =
	"Make another user an administrator before closing your account."
export const CREDENTIALS_MISMATCH_MESSAGE = "The email or password does not match this account."

/** A 403 the controller audits with the `credentials_mismatch` reason. */
export class AccountDeletionCredentialsMismatch extends ForbiddenException {
	constructor() {
		super(CREDENTIALS_MISMATCH_MESSAGE)
	}
}

/**
 * ACC-5B: self-service account deletion. Nothing is erased: the login is
 * suspended (the same flag SET-9 deactivation uses), every session ends, and
 * the optional profile data is cleared (D-5). Invoice records and the identity
 * on them are kept, as BIR retention requires.
 */
@Injectable()
export class AccountDeletionService {
	private readonly db = createDBClient()

	constructor(
		private readonly usersService: UsersService,
		private readonly emailService: EmailService
	) {}

	async request(userId: string | undefined, input: AccountDeletionRequest, sourceIp = "unknown") {
		if (!userId) throw new UnauthorizedException("Your session has expired")

		// Counted before the password is checked, so the endpoint cannot be used to guess it.
		const budget = await this.usersService.consumeResetBudget(
			"account-deletion-user",
			userId,
			ACCOUNT_DELETION_LIMIT,
			ACCOUNT_DELETION_WINDOW_MS
		)
		if (!budget.allowed)
			throw new HttpException(
				"Too many account deletion attempts. Please try again later.",
				HttpStatus.TOO_MANY_REQUESTS
			)

		const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1)
		if (!user || user.isSuspended) throw new UnauthorizedException("Your session has expired")

		if (input.email.trim().toLowerCase() !== user.email.trim().toLowerCase())
			throw new AccountDeletionCredentialsMismatch()
		const [credential] = await this.db
			.select({ password: accounts.password })
			.from(accounts)
			.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
			.limit(1)
		if (!credential?.password) throw new AccountDeletionCredentialsMismatch()
		const authContext = await getAuth().$context
		const matches = await authContext.password.verify({
			hash: credential.password,
			password: input.password,
		})
		if (!matches) throw new AccountDeletionCredentialsMismatch()

		await this.db.transaction(async tx => {
			if (user.companyId && user.isAdmin && !user.lockedAt) {
				const companyId = user.companyId
				await tx.execute(
					sql`SELECT pg_advisory_xact_lock(hashtext(${`company-user-admin:${companyId}`}))`
				)
				// D-4: the company's only active user may close their account.
				const [otherActiveUser] = await tx
					.select({ id: users.id })
					.from(users)
					.where(
						and(eq(users.companyId, companyId), ne(users.id, user.id), eq(users.isSuspended, false))
					)
					.limit(1)
				if (otherActiveUser) {
					try {
						await this.usersService.assertAnotherCompanyAdministrator(
							tx,
							user.id,
							companyId,
							LAST_ADMINISTRATOR_MESSAGE
						)
					} catch (error) {
						if (error instanceof BadRequestException)
							throw new ConflictException(LAST_ADMINISTRATOR_MESSAGE)
						throw error
					}
				}
			}

			const [suspended] = await tx
				.update(users)
				.set({
					isSuspended: true,
					updatedAt: new Date(),
					// D-5: optional profile data BIR retention does not need.
					phoneNumber: null,
					address: null,
					nationality: null,
					birthdate: null,
					gender: null,
					image: null,
				})
				.where(and(eq(users.id, user.id), eq(users.isSuspended, false)))
				.returning({ id: users.id })
			if (!suspended) throw new UnauthorizedException("Your session has expired")
			await tx.delete(userEsigns).where(eq(userEsigns.userId, user.id))
			await tx.delete(sessions).where(eq(sessions.userId, user.id))
			// P14: no email or name in the event; the user ID links it to the account.
			await tx.insert(securityEvents).values({
				eventType: "account_deletion_requested",
				userId: user.id,
				ipAddress: sourceIp,
				details: {
					action: "deletion_requested",
					source: "self_service",
					companyId: user.companyId ?? null,
				},
			})
		})

		await this.notifyAdministrators(user)
		return { status: "requested" as const }
	}

	/** After the commit: a failed email is logged without the address and never fails the request. */
	private async notifyAdministrators(user: typeof users.$inferSelect) {
		if (!user.companyId) return
		try {
			const administrators = await this.db
				.select({ email: users.email, name: users.name })
				.from(users)
				.where(
					and(
						eq(users.companyId, user.companyId),
						ne(users.id, user.id),
						eq(users.isAdmin, true),
						eq(users.isSuspended, false),
						isNull(users.lockedAt)
					)
				)
			for (const administrator of administrators) {
				try {
					const sent = await this.emailService.sendAccountDeletionRequestedEmail(
						administrator.email,
						buildAccountDeletionRequestedEmailTemplate({
							administratorName: administrator.name,
							userName: user.name,
						})
					)
					if (!sent.success) logger.warn("Account deletion notice was not delivered")
				} catch {
					logger.warn("Account deletion notice could not be sent")
				}
			}
		} catch {
			logger.warn("Account deletion notices could not be prepared")
		}
	}
}
