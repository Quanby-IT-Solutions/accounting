import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	HttpStatus,
	Injectable,
	Logger,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import {
	createHash,
	createHmac,
	randomBytes,
	randomInt,
	randomUUID,
	timingSafeEqual,
} from "node:crypto"
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm"

import { getAuth } from "@repo/auth"
import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	APPLICANT_ONBOARDING_COLLECTION,
	APPLICANT_ONBOARDING_PATH,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	initialApplicantApplication,
	normalizeAllowedRoutes,
	USER_MANAGEMENT_ROUTE,
	type AppRoutePath,
} from "@repo/contracts"
import { getPasswordPolicyErrors } from "@repo/contracts/password-policy"
import { createDBClient } from "@repo/db/client"
import {
	accounts,
	branches,
	companies,
	companyWorkspaceMemberships,
	gamPageCollections,
	passwordHistory,
	securityEvents,
	sessions,
	userEsigns,
	userPageAccess,
	users,
	verifications,
} from "@repo/db/schema"

import {
	assertManagedCompanyUser,
	isCompanyAdministrator,
	isPlatformAdministrator,
	requireCurrentActor,
	requireHomeActor,
} from "@/common/security/actor-policy"
import { assertPasswordNotBreached } from "@/common/security/password-breach-check"
import { PasswordResetRateLimitException } from "@/common/security/password-reset-rate-limit.exception"
import { isSelfProfileChange } from "@/common/security/self-profile"

import { assertCompanyStorageKey, detectUploadType } from "../../upload/upload-policy"
import { SecurityEventsService } from "../security-events/security-events.service"
import { CreateUserDto, UpdateUserDto } from "./dto"
import { RegisterAccountDto, RegisterAccountSchema } from "./dto/register-account.dto"
import { EmailService } from "./email.service"

const PASSWORD_HISTORY_LIMIT = 5
const APPLICANT_EMAIL_CODE_TTL_MS = 10 * 60 * 1000
const logger = new Logger("UsersService")

function newApplicantEmailCode() {
	return String(randomInt(1_000_000)).padStart(6, "0")
}

function applicantEmailCodeIdentifier(userId: string) {
	return `applicant-email-verification:${userId}`
}

function hashApplicantEmailCode(secret: string, userId: string, code: string) {
	return createHmac("sha256", secret)
		.update(`${applicantEmailCodeIdentifier(userId)}:${code}`)
		.digest("hex")
}

function rethrowAccountWriteError(error: unknown): never {
	const failure = error as { code?: string; cause?: { code?: string } }
	if (failure.code === "23505" || failure.cause?.code === "23505") {
		throw new ConflictException("User with this email already exists")
	}
	throw error
}

type PasswordResetOptions = {
	currentPassword?: string
	actorId?: string
	currentSessionId?: string
	forceChangeOnNextLogin?: boolean
	clearMustChangePassword?: boolean
}

type UserRow = typeof users.$inferSelect
type UserWithPageAccess = UserRow & {
	onboardingRequired: boolean
	clientWorkspaceIds: string[]
	clientWorkspaces: {
		id: string
		name: string
		tradeName: string
		role: "accountant"
		workspaceStatus: "active" | "archived"
	}[]
	allowedRoutes: AppRoutePath[]
	restrictedRedirectPath: AppRoutePath
}
type DbClient = ReturnType<typeof createDBClient>
type PageAccessWriter = Pick<DbClient, "delete" | "insert">
type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0]

@Injectable()
export class UsersService {
	private readonly db = createDBClient()

	constructor(
		private readonly emailService: EmailService,
		private readonly securityEventsService: SecurityEventsService
	) {}

	private async hashPassword(password: string): Promise<string> {
		const authContext = await getAuth().$context
		return authContext.password.hash(password)
	}

	private buildUserSecurityDetails(user: {
		id: string
		name: string
		email: string
		role: string
	}) {
		return {
			userId: user.id,
			userName: user.name,
			email: user.email,
			role: user.role,
		}
	}

	private assertKnownRoutes(routes: readonly string[]) {
		const invalidRoutes = routes.filter(route => !APP_ROUTE_PATHS.includes(route as AppRoutePath))
		if (invalidRoutes.length > 0) {
			throw new BadRequestException(`Unknown route path: ${invalidRoutes.join(", ")}`)
		}
	}

	private normalizeRouteAccess(routes: readonly string[] | null | undefined) {
		this.assertKnownRoutes(routes ?? [])
		return normalizeAllowedRoutes(routes)
	}

	private normalizeRestrictedRedirectPath(
		routePath: string | null | undefined,
		allowedRoutes: readonly AppRoutePath[]
	) {
		if (!routePath) return DASHBOARD_ROUTE
		this.assertKnownRoutes([routePath])
		return allowedRoutes.includes(routePath as AppRoutePath)
			? (routePath as AppRoutePath)
			: DASHBOARD_ROUTE
	}

	private async hydratePageAccess(rows: UserRow[]): Promise<UserWithPageAccess[]> {
		if (rows.length === 0) return []

		const ids = rows.map(row => row.id)
		const accessRows = await this.db
			.select({
				userId: userPageAccess.userId,
				routePath: userPageAccess.routePath,
			})
			.from(userPageAccess)
			.where(inArray(userPageAccess.userId, ids))

		const accessByUser = new Map<string, AppRoutePath[]>()
		for (const row of accessRows) {
			if (!APP_ROUTE_PATHS.includes(row.routePath as AppRoutePath)) continue
			const routes = accessByUser.get(row.userId) ?? []
			routes.push(row.routePath as AppRoutePath)
			accessByUser.set(row.userId, routes)
		}
		const homeIds = rows.map(row => row.companyId).filter((id): id is string => Boolean(id))
		const memberships = homeIds.length
			? await this.db
					.select({
						userId: companyWorkspaceMemberships.userId,
						id: companies.id,
						name: companies.legalName,
						tradeName: companies.tradeName,
						workspaceStatus: companies.workspaceStatus,
						managingFirmCompanyId: companies.managingFirmCompanyId,
					})
					.from(companyWorkspaceMemberships)
					.innerJoin(companies, eq(companies.id, companyWorkspaceMemberships.companyId))
					.where(
						and(
							inArray(companyWorkspaceMemberships.userId, ids),
							eq(companyWorkspaceMemberships.role, "accountant"),
							inArray(companies.managingFirmCompanyId, homeIds)
						)
					)
			: []

		return rows.map(row => {
			const clientWorkspaces = memberships
				.filter(
					member =>
						member.userId === row.id &&
						member.managingFirmCompanyId === row.companyId &&
						member.workspaceStatus !== "deleted"
				)
				.map(({ id, name, tradeName, workspaceStatus }) => ({
					id,
					name,
					tradeName,
					workspaceStatus:
						workspaceStatus === "archived" ? ("archived" as const) : ("active" as const),
					role: "accountant" as const,
				}))
			const storedRoutes = accessByUser.get(row.id)
			const allowedRoutes = this.normalizeRouteAccess(
				isPlatformAdministrator(row.id)
					? APP_ROUTE_PATHS
					: row.companyId && row.isAdmin
						? COMPANY_ADMIN_APP_ROUTE_PATHS
						: row.role === "accountant"
							? (storedRoutes ?? []).filter(route => ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
							: storedRoutes?.length
								? storedRoutes
								: [DASHBOARD_ROUTE]
			)
			// Stored redirects can outlive retired pages. Reading an old account must
			// not fail the entire list; new create/update inputs remain strict below.
			const restrictedRedirectPath =
				allowedRoutes.find(route => route === row.restrictedRedirectPath) ?? DASHBOARD_ROUTE
			return {
				...row,
				onboardingRequired:
					typeof row.restrictedRedirectPath === "string" &&
					row.restrictedRedirectPath === APPLICANT_ONBOARDING_PATH,
				clientWorkspaceIds: clientWorkspaces.map(client => client.id),
				clientWorkspaces,
				allowedRoutes,
				restrictedRedirectPath,
			}
		})
	}

	private async hydrateOne(row: UserRow): Promise<UserWithPageAccess> {
		const hydrated = await this.hydratePageAccess([row])
		return hydrated[0]!
	}

	private async replacePageAccess(
		tx: PageAccessWriter,
		userId: string,
		allowedRoutes: readonly AppRoutePath[],
		grantedById?: string | null,
		options: { keepUntouched?: boolean } = {}
	) {
		// This application shares its database with the full accounting system.
		// Replace invoice-app grants without removing access owned by other modules.
		// SET-10: on an edit only the removed grants are deleted, so an untouched
		// grant keeps who granted it and when.
		const removable = options.keepUntouched
			? APP_ROUTE_PATHS.filter(route => !allowedRoutes.includes(route))
			: APP_ROUTE_PATHS
		if (removable.length > 0)
			await tx
				.delete(userPageAccess)
				.where(and(eq(userPageAccess.userId, userId), inArray(userPageAccess.routePath, removable)))

		if (allowedRoutes.length === 0) return

		const insert = tx.insert(userPageAccess).values(
			allowedRoutes.map(routePath => ({
				userId,
				routePath,
				grantedById: grantedById ?? null,
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
		)
		await (options.keepUntouched ? insert.onConflictDoNothing() : insert)
	}

	private async assertUserManager(
		tx: DbTransaction,
		actor: Awaited<ReturnType<typeof requireCurrentActor>>
	) {
		const homeCompanyId = actor.homeCompanyId === undefined ? actor.companyId : actor.homeCompanyId
		const [fresh] = await tx
			.select({ id: users.id })
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					homeCompanyId ? eq(users.companyId, homeCompanyId) : isNull(users.companyId),
					!isPlatformAdministrator(actor.id) ? eq(users.isAdmin, true) : undefined,
					eq(users.isSuspended, false),
					isNull(users.lockedAt),
					eq(users.mustChangePassword, false)
				)
			)
			.for("share")
		if (!fresh)
			throw new ForbiddenException("User administration access changed. Reload before saving.")
	}

	private async resolveUserBranch(
		tx: DbTransaction,
		input: {
			companyId: string | null
			role: UserRow["role"]
			isAdmin: boolean
			branchId?: number | null
		}
	): Promise<number | null> {
		if (input.isAdmin && input.role === "super_administrator") {
			if (input.branchId !== null && input.branchId !== undefined)
				throw new BadRequestException(
					"Company administrators use all company branches; remove the branch assignment."
				)
			return null
		}
		if (!input.companyId || !Number.isSafeInteger(input.branchId) || Number(input.branchId) <= 0)
			throw new BadRequestException("Assign staff to one active branch in this company.")
		const [branch] = await tx
			.select({ id: branches.id })
			.from(branches)
			.where(
				and(
					eq(branches.id, input.branchId!),
					eq(branches.companyId, input.companyId),
					eq(branches.isActive, true),
					eq(branches.status, "active")
				)
			)
			.for("share")
		if (!branch) throw new BadRequestException("Select an active branch in this company.")
		return branch.id
	}

	private async clientAssignmentFirm(
		tx: DbTransaction,
		actor: Awaited<ReturnType<typeof requireHomeActor>>
	) {
		if (!isPlatformAdministrator(actor.id))
			throw new ForbiddenException(
				"Client assignment changes require explicit platform administrator access."
			)
		if (
			!actor.companyId ||
			!actor.isAdmin ||
			actor.isSuspended ||
			actor.lockedAt ||
			actor.mustChangePassword
		)
			throw new ForbiddenException(
				"A current home-firm administrator is required to assign clients."
			)
		const [freshAdmin] = await tx
			.select({ id: users.id })
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					eq(users.companyId, actor.companyId),
					eq(users.isAdmin, true),
					eq(users.isSuspended, false),
					isNull(users.lockedAt),
					eq(users.mustChangePassword, false)
				)
			)
			.for("share")
		if (!freshAdmin)
			throw new ForbiddenException(
				"Home-firm administrator access changed. Reload before assigning clients."
			)
		const [firm] = await tx
			.select()
			.from(companies)
			.where(eq(companies.id, actor.companyId))
			.for("update")
		if (
			!firm ||
			firm.workspaceType !== "accounting_firm" ||
			firm.workspaceStatus !== "active" ||
			firm.managingFirmCompanyId
		)
			throw new ForbiddenException(
				"Client assignments require an active accounting firm workspace."
			)
		return firm
	}
	/** Explicit staff assignment never replaces viewer/administrator memberships or another firm's grants. */
	private async replaceClientWorkspaces(
		tx: DbTransaction,
		actor: Awaited<ReturnType<typeof requireHomeActor>>,
		target: Pick<UserRow, "id" | "companyId" | "role" | "isAdmin" | "isSuspended" | "lockedAt">,
		ids: string[],
		firm: typeof companies.$inferSelect
	) {
		if (
			ids.length > 200 ||
			new Set(ids).size !== ids.length ||
			ids.some(id => typeof id !== "string" || !id.trim() || id !== id.trim() || id.length > 200)
		)
			throw new BadRequestException("Choose each valid client workspace only once.")
		if (target.companyId !== actor.companyId)
			throw new ForbiddenException(
				"Client assignments are only available for this firm's own staff."
			)
		if (
			ids.length &&
			(target.role !== "accountant" || target.isAdmin || target.isSuspended || target.lockedAt)
		)
			throw new BadRequestException("Only an active Accountant can be assigned client workspaces.")
		const clients = await tx
			.select({
				id: companies.id,
				workspaceStatus: companies.workspaceStatus,
				workspaceType: companies.workspaceType,
			})
			.from(companies)
			.where(eq(companies.managingFirmCompanyId, firm.id))
			.for("share")
		if (
			ids.some(
				id =>
					!clients.some(
						client =>
							client.id === id &&
							client.workspaceStatus === "active" &&
							client.workspaceType === "business"
					)
			)
		)
			throw new BadRequestException("Select active client workspaces managed by this firm only.")
		const clientIds = clients.map(client => client.id)
		if (clientIds.length) {
			const existing = await tx
				.select({
					companyId: companyWorkspaceMemberships.companyId,
					role: companyWorkspaceMemberships.role,
				})
				.from(companyWorkspaceMemberships)
				.where(
					and(
						eq(companyWorkspaceMemberships.userId, target.id),
						inArray(companyWorkspaceMemberships.companyId, clientIds)
					)
				)
				.for("update")
			if (existing.some(member => ids.includes(member.companyId) && member.role !== "accountant"))
				throw new ConflictException(
					"This staff member already has a different access role for a selected client. Review that role in Client Workspaces first."
				)
			await tx
				.delete(companyWorkspaceMemberships)
				.where(
					and(
						eq(companyWorkspaceMemberships.userId, target.id),
						eq(companyWorkspaceMemberships.role, "accountant"),
						inArray(companyWorkspaceMemberships.companyId, clientIds)
					)
				)
		}
		if (ids.length)
			await tx.insert(companyWorkspaceMemberships).values(
				ids.map(companyId => ({
					companyId,
					userId: target.id,
					role: "accountant" as const,
					grantedByUserId: actor.id,
				}))
			)
		await tx.insert(securityEvents).values({
			eventType: "account_change",
			userId: target.id,
			details: {
				actorId: actor.id,
				companyId: actor.companyId,
				action: "client_workspaces_updated",
				clientWorkspaceIds: ids,
			},
		})
	}

	private async assertAnotherActiveUserManagementAdmin(
		targetUserId: string,
		companyId?: string | null
	) {
		const allUsers = companyId ? await this.findForCompany(companyId) : await this.findAll()
		const hasAnotherAdmin = allUsers.some(
			user =>
				user.id !== targetUserId &&
				user.isAdmin &&
				!user.isSuspended &&
				!user.lockedAt &&
				user.allowedRoutes.includes(USER_MANAGEMENT_ROUTE)
		)

		if (!hasAnotherAdmin) {
			throw new BadRequestException(
				"At least one active user must retain access to User Management."
			)
		}
	}

	private async assertPasswordPolicy(password: string, _user?: { email?: string; name?: string }) {
		const violations = getPasswordPolicyErrors(password)
		if (violations.length > 0) {
			throw new BadRequestException(violations.join("; "))
		}
		await assertPasswordNotBreached(password)
	}

	private async assertAnotherCompanyAdministrator(
		tx: DbTransaction,
		targetUserId: string,
		companyId: string,
		refusal = "At least one active company Admin must remain."
	) {
		await tx.execute(
			sql`SELECT pg_advisory_xact_lock(hashtext(${`company-user-admin:${companyId}`}))`
		)
		const [anotherAdmin] = await tx
			.select({ id: users.id })
			.from(users)
			.where(
				and(
					eq(users.companyId, companyId),
					ne(users.id, targetUserId),
					eq(users.isAdmin, true),
					eq(users.isSuspended, false),
					isNull(users.lockedAt)
				)
			)
			.limit(1)
		if (!anotherAdmin) throw new BadRequestException(refusal)
	}

	/** Do not apply a decision about company authority to a concurrently changed account. */
	private managedUserSnapshot(user: UserRow) {
		return and(
			eq(users.id, user.id),
			user.companyId === null ? isNull(users.companyId) : eq(users.companyId, user.companyId),
			eq(users.role, user.role),
			eq(users.isAdmin, user.isAdmin),
			typeof user.branchId === "number"
				? eq(users.branchId, user.branchId)
				: isNull(users.branchId),
			eq(users.isSuspended, user.isSuspended),
			user.lockedAt ? eq(users.lockedAt, user.lockedAt) : isNull(users.lockedAt),
			// PostgreSQL defaults can contain microseconds that JavaScript Dates cannot retain.
			sql`date_trunc('milliseconds', ${users.updatedAt}) = ${user.updatedAt.toISOString()}::timestamp`
		)
	}

	private async getCredentialAccount(userId: string) {
		const [account] = await this.db
			.select()
			.from(accounts)
			.where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
			.limit(1)
		return account ?? null
	}

	private async getRecentPasswordHashes(userId: string, currentPasswordHash?: string | null) {
		const historyRows = await this.db
			.select({ passwordHash: passwordHistory.passwordHash })
			.from(passwordHistory)
			.where(eq(passwordHistory.userId, userId))
			.orderBy(desc(passwordHistory.createdAt))
			.limit(PASSWORD_HISTORY_LIMIT)

		const hashes = historyRows.map(row => row.passwordHash)
		if (currentPasswordHash && !hashes.includes(currentPasswordHash)) {
			hashes.unshift(currentPasswordHash)
		}
		return hashes.slice(0, PASSWORD_HISTORY_LIMIT)
	}

	private async ensurePasswordNotReused(
		userId: string,
		password: string,
		currentPasswordHash?: string | null
	) {
		const authContext = await getAuth().$context
		const recentHashes = await this.getRecentPasswordHashes(userId, currentPasswordHash)

		for (const previousHash of recentHashes) {
			const matches = await authContext.password.verify({
				hash: previousHash,
				password,
			})
			if (matches) {
				throw new BadRequestException("Password cannot match any of your last 5 passwords")
			}
		}
	}

	private async verifyCurrentPassword(userId: string, currentPassword: string) {
		const authContext = await getAuth().$context
		const credentialAccount = await this.getCredentialAccount(userId)

		if (!credentialAccount?.password) {
			throw new BadRequestException("Current password could not be verified")
		}

		const isValid = await authContext.password.verify({
			hash: credentialAccount.password,
			password: currentPassword,
		})

		if (!isValid) {
			throw new BadRequestException("Current password is incorrect")
		}

		return credentialAccount
	}

	/** Create an unassigned workspace owner; existing-company invitations remain privileged. */
	async register(input: RegisterAccountDto, sourceIp = "unknown") {
		return this.createRegistration(input, sourceIp, false)
	}

	async registerApplicant(input: RegisterAccountDto, sourceIp = "unknown") {
		const applicant = await this.applicantRegistrationOperation(() =>
			this.createRegistration(input, sourceIp, true)
		)
		return { ...applicant, verificationRequired: true as const }
	}

	private async createRegistration(
		input: RegisterAccountDto,
		sourceIp: string,
		requiresOnboarding: boolean
	) {
		const parsed = RegisterAccountSchema.safeParse(input)
		if (!parsed.success)
			throw new BadRequestException("Please check your name, email and password.")
		const { name, email, password } = parsed.data
		if (!(await this.consumeResetBudget("registration-ip", sourceIp, 10, 15 * 60 * 1000)).allowed) {
			throw new HttpException(
				"Too many sign-up attempts. Please try again later.",
				HttpStatus.TOO_MANY_REQUESTS
			)
		}
		await this.assertPasswordPolicy(password, { name, email })
		const passwordHash = await this.hashPassword(password)
		const id = randomUUID()
		const code = requiresOnboarding ? newApplicantEmailCode() : null
		const verification = code
			? {
					identifier: applicantEmailCodeIdentifier(id),
					value: hashApplicantEmailCode((await getAuth().$context).secret, id, code),
					expiresAt: new Date(Date.now() + APPLICANT_EMAIL_CODE_TTL_MS),
				}
			: null
		try {
			await this.db.transaction(async tx => {
				await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`registration:${email}`}))`)
				const [existing] = await tx
					.select({ id: users.id })
					.from(users)
					.where(eq(sql`lower(${users.email})`, email))
					.limit(1)
				if (existing)
					throw new ConflictException("An account with this email already exists. Please sign in.")
				await tx.insert(users).values({
					id,
					name,
					fullname: name,
					email,
					role: requiresOnboarding ? "accountant" : "super_administrator",
					isAdmin: !requiresOnboarding,
					companyId: null,
					branchId: null,
					officeId: null,
					emailVerified: false,
					isSuspended: false,
					failedLoginCount: 0,
					lockedAt: null,
					mustChangePassword: false,
					passwordExpiresAt: null,
					restrictedRedirectPath: requiresOnboarding ? APPLICANT_ONBOARDING_PATH : DASHBOARD_ROUTE,
				})
				await tx.insert(accounts).values({
					id: randomUUID(),
					accountId: id,
					providerId: "credential",
					userId: id,
					password: passwordHash,
				})
				await tx.insert(passwordHistory).values({ userId: id, passwordHash })
				if (verification) {
					await tx.insert(gamPageCollections).values({
						moduleKey: APPLICANT_ONBOARDING_COLLECTION,
						collectionKey: id,
						payload: initialApplicantApplication,
						updatedBy: id,
					})
					await tx.insert(verifications).values(verification)
				} else {
					await this.replacePageAccess(tx, id, CORE_APP_ROUTE_PATHS)
				}
				await tx.insert(securityEvents).values({
					userId: id,
					eventType: "account_change",
					ipAddress: sourceIp,
					details: {
						action: "registered",
						registration: requiresOnboarding ? "applicant" : "new_workspace",
						companyId: null,
					},
				})
			})
		} catch (error) {
			const failure = error as { code?: string; cause?: { code?: string } }
			if (failure.code === "23505" || failure.cause?.code === "23505") {
				throw new ConflictException("An account with this email already exists. Please sign in.")
			}
			throw error
		}
		if (code) await this.sendApplicantCode(email, code)
		return { id, email }
	}

	private async applicantRegistrationOperation<T>(operation: () => Promise<T>) {
		try {
			return await operation()
		} catch (error) {
			if (error instanceof HttpException) throw error
			logger.error("Applicant registration or verification is temporarily unavailable.")
			throw new ServiceUnavailableException(
				"Registration is temporarily unavailable. Please try again."
			)
		}
	}

	private async sendApplicantCode(email: string, code: string) {
		try {
			const result = await this.emailService.sendApplicantVerificationCode(email, code)
			if (result.success) return
		} catch {
			// Do not expose recipient information or mail diagnostics.
		}
		logger.warn("Applicant verification email could not be sent.")
	}

	async resendApplicantEmail(email: string, sourceIp = "unknown") {
		const normalizedEmail = email.trim().toLowerCase()
		return this.applicantRegistrationOperation(async () => {
			await this.enforceApplicantCodeBudgets("resend", normalizedEmail, sourceIp, 3)
			const code = newApplicantEmailCode()
			const secret = (await getAuth().$context).secret
			const shouldSend = await this.db.transaction(async tx => {
				const [user] = await tx
					.select({
						id: users.id,
						emailVerified: users.emailVerified,
						isSuspended: users.isSuspended,
					})
					.from(users)
					.where(
						and(
							eq(users.email, normalizedEmail),
							eq(users.restrictedRedirectPath, APPLICANT_ONBOARDING_PATH)
						)
					)
					.for("update")
				if (!user || user.emailVerified || user.isSuspended) return false
				const identifier = applicantEmailCodeIdentifier(user.id)
				await tx.delete(verifications).where(eq(verifications.identifier, identifier))
				await tx.insert(verifications).values({
					identifier,
					value: hashApplicantEmailCode(secret, user.id, code),
					expiresAt: new Date(Date.now() + APPLICANT_EMAIL_CODE_TTL_MS),
				})
				return true
			})
			if (shouldSend) await this.sendApplicantCode(normalizedEmail, code)
			return { message: "If verification is needed, a new code will be sent." }
		})
	}

	async verifyApplicantEmail(
		input: { email: string; code: string; password: string },
		sourceIp = "unknown"
	) {
		const email = input.email.trim().toLowerCase()
		return this.applicantRegistrationOperation(async () => {
			await this.enforceApplicantCodeBudgets("verify", email, sourceIp, 8)
			const invalid = () =>
				new BadRequestException("Invalid or expired verification code or password")
			const authContext = await getAuth().$context
			await this.db.transaction(async tx => {
				const [user] = await tx
					.select({
						id: users.id,
						emailVerified: users.emailVerified,
						isSuspended: users.isSuspended,
					})
					.from(users)
					.where(
						and(eq(users.email, email), eq(users.restrictedRedirectPath, APPLICANT_ONBOARDING_PATH))
					)
					.for("update")
				if (!user || user.emailVerified || user.isSuspended) throw invalid()
				const identifier = applicantEmailCodeIdentifier(user.id)
				const [verification] = await tx
					.select({ value: verifications.value, expiresAt: verifications.expiresAt })
					.from(verifications)
					.where(eq(verifications.identifier, identifier))
					.for("update")
				if (
					!verification ||
					verification.expiresAt.getTime() <= Date.now() ||
					!/^[0-9a-f]{64}$/u.test(verification.value) ||
					!timingSafeEqual(
						Buffer.from(verification.value, "hex"),
						Buffer.from(hashApplicantEmailCode(authContext.secret, user.id, input.code), "hex")
					)
				)
					throw invalid()
				const [credential] = await tx
					.select({ password: accounts.password })
					.from(accounts)
					.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
					.limit(1)
				if (
					!credential?.password ||
					!(await authContext.password.verify({
						hash: credential.password,
						password: input.password,
					}))
				)
					throw invalid()
				await tx
					.update(users)
					.set({ emailVerified: true, updatedAt: new Date() })
					.where(eq(users.id, user.id))
				await tx.delete(verifications).where(eq(verifications.identifier, identifier))
			})
			return { verified: true as const }
		})
	}

	private async enforceApplicantCodeBudgets(
		action: "resend" | "verify",
		email: string,
		sourceIp: string,
		maxPerEmail: number
	) {
		for (const [scope, key, limit] of [
			["ip", sourceIp, 30],
			["email", email, maxPerEmail],
		] as const) {
			if (!(await this.consumeResetBudget(`applicant-${action}-${scope}`, key, limit)).allowed)
				throw new HttpException(
					"Too many verification attempts. Please try again later.",
					HttpStatus.TOO_MANY_REQUESTS
				)
		}
	}

	private assertCompanyUserInput(
		actor: Awaited<ReturnType<typeof requireCurrentActor>>,
		input: Pick<UpdateUserDto, "companyId" | "isAdmin" | "officeId" | "allowedRoutes" | "role">
	) {
		if (isPlatformAdministrator(actor.id)) return
		if (!isCompanyAdministrator(actor))
			throw new ForbiddenException("Company administrator access is required")
		if (input.companyId !== undefined || (input.isAdmin !== undefined && input.isAdmin !== false))
			throw new ForbiddenException(
				"Company assignment and administrator flags are managed by the system"
			)
		if (input.officeId !== undefined && input.officeId !== null)
			throw new ForbiddenException("Office assignment is managed by the system")
		if (input.allowedRoutes?.some(route => !COMPANY_ADMIN_APP_ROUTE_PATHS.includes(route)))
			throw new ForbiddenException("Only company workspace pages may be granted")
		if (
			input.role === "accountant" &&
			input.allowedRoutes?.some(route => !ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
		)
			throw new ForbiddenException("Accountants cannot be granted user administration pages")
	}

	/** Create an invited account inside the authenticated administrator's company. */
	async create(createUserDto: CreateUserDto, actorId?: string) {
		const hasClientAssignments = Boolean(createUserDto.clientWorkspaceIds?.length)
		const actor = await (hasClientAssignments ? requireHomeActor : requireCurrentActor)(actorId)
		this.assertCompanyUserInput(actor, createUserDto)
		const platformAdmin = isPlatformAdministrator(actor.id)
		const companyId = platformAdmin ? (createUserDto.companyId ?? actor.companyId) : actor.companyId
		if (!companyId)
			throw new BadRequestException("Select a company before creating a workspace user.")
		if (hasClientAssignments && companyId !== actor.companyId)
			throw new ForbiddenException(
				"Client assignments are only available for this firm's own staff."
			)
		if (platformAdmin && createUserDto.companyId && companyId !== actor.companyId) {
			const [company] = await this.db
				.select({ id: companies.id })
				.from(companies)
				.where(eq(companies.id, companyId))
				.limit(1)
			if (!company) throw new BadRequestException("The selected company does not exist.")
		}
		const role = createUserDto.role ?? "accountant"
		createUserDto = {
			...createUserDto,
			email: createUserDto.email.trim().toLowerCase(),
			name: createUserDto.name.trim(),
			username: createUserDto.username?.trim(),
		}
		if (!createUserDto.name) throw new BadRequestException("Name is required")
		if (
			role === "accountant" &&
			createUserDto.allowedRoutes?.some(route => !ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
		)
			throw new ForbiddenException("Accountants cannot be granted user administration pages")
		const existingUsers = await this.db
			.select({ id: users.id })
			.from(users)
			.where(eq(sql`lower(${users.email})`, createUserDto.email))
			.limit(1)

		if (existingUsers.length > 0) {
			throw new ConflictException("User with this email already exists")
		}

		await this.assertPasswordPolicy(createUserDto.password, {
			email: createUserDto.email,
			name: createUserDto.name,
		})

		const hashedPassword = await this.hashPassword(createUserDto.password)
		const userId = randomUUID()
		const allowedRoutes = this.normalizeRouteAccess(
			role === "super_administrator" ? COMPANY_ADMIN_APP_ROUTE_PATHS : createUserDto.allowedRoutes
		)
		const restrictedRedirectPath = this.normalizeRestrictedRedirectPath(
			createUserDto.restrictedRedirectPath,
			allowedRoutes
		)

		const newUser = await this.db
			.transaction(async tx => {
				await this.assertUserManager(tx, actor)
				const branchId = await this.resolveUserBranch(tx, {
					companyId,
					role,
					isAdmin: role === "super_administrator",
					branchId: createUserDto.branchId,
				})
				const assignmentFirm = hasClientAssignments
					? await this.clientAssignmentFirm(tx, actor)
					: undefined
				const [createdUser] = await tx
					.insert(users)
					.values({
						id: userId,
						email: createUserDto.email,
						name: createUserDto.name,
						fullname: createUserDto.fullname,
						username: createUserDto.username,
						position: createUserDto.position,
						branchId,
						officeId: createUserDto.officeId ?? null,
						image: createUserDto.image,
						firstname: createUserDto.firstname,
						lastname: createUserDto.lastname,
						role,
						isAdmin: role === "super_administrator",
						companyId,
						restrictedRedirectPath,
						phoneNumber: createUserDto.phoneNumber,
						address: createUserDto.address,
						nationality: createUserDto.nationality,
						birthdate: createUserDto.birthdate,
						gender: createUserDto.gender,
						emailVerified: false,
						isSuspended: createUserDto.isSuspended ?? false,
						failedLoginCount: 0,
						lockedAt: null,
						lastLoginAt: null,
						dormantFlaggedAt: null,
						passwordExpiresAt: null,
						mustChangePassword: true,
						createdAt: new Date(),
						updatedAt: new Date(),
					})
					.returning()

				await tx.insert(accounts).values({
					id: randomUUID(),
					accountId: userId,
					providerId: "credential",
					userId,
					password: hashedPassword,
				})

				await tx.insert(passwordHistory).values({
					userId,
					passwordHash: hashedPassword,
					createdAt: new Date(),
				})

				await this.replacePageAccess(tx, userId, allowedRoutes, actor.id)

				if (!createdUser) {
					throw new ConflictException("Failed to create user")
				}
				if (hasClientAssignments)
					await this.replaceClientWorkspaces(
						tx,
						actor,
						createdUser,
						createUserDto.clientWorkspaceIds!,
						assignmentFirm!
					)
				await tx.insert(securityEvents).values({
					eventType: "account_change",
					userId,
					details: {
						...this.buildUserSecurityDetails(createdUser),
						actorId: actor.id,
						action: "created",
						companyId,
						allowedRoutes,
						restrictedRedirectPath,
						isSuspended: createUserDto.isSuspended ?? false,
						passwordExpiresAt: null,
					},
				})

				return createdUser
			})
			.catch(rethrowAccountWriteError)

		return this.hydrateOne(newUser)
	}

	/**
	 * Get all users
	 */
	async findAll() {
		const rows = await this.db.select().from(users).orderBy(desc(users.createdAt))
		return this.hydratePageAccess(rows)
	}

	async findForCompany(companyId: string, role?: string) {
		const rows = await this.db
			.select()
			.from(users)
			.where(
				and(
					eq(users.companyId, companyId),
					role ? eq(users.role, role as UserRow["role"]) : undefined
				)
			)
			.orderBy(desc(users.createdAt))
		return this.hydratePageAccess(rows)
	}

	async listForActor(actorId: string | undefined, role?: string) {
		const actor = await requireCurrentActor(actorId)
		if (isPlatformAdministrator(actor.id)) return role ? this.findByRole(role) : this.findAll()
		if (isCompanyAdministrator(actor)) return this.findForCompany(actor.companyId!, role)
		const user = await this.findOne(actor.id)
		return role && user.role !== role ? [] : [user]
	}

	async findOneForActor(id: string, actorId: string | undefined) {
		const actor = await (id === actorId ? requireHomeActor : requireCurrentActor)(actorId, {
			allowPasswordChangeRequired: true,
		})
		const target = await this.findOne(id)
		if (actor.id !== id) assertManagedCompanyUser(actor, target)
		return target
	}

	/**
	 * Get a single user by ID
	 */
	async findOne(id: string) {
		const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1)
		const user = result[0]

		if (!user) {
			throw new NotFoundException(`User with ID ${id} not found`)
		}

		return this.hydrateOne(user)
	}

	/**
	 * Get a user by email
	 */
	async findByEmail(email: string) {
		const result = await this.db.select().from(users).where(eq(users.email, email)).limit(1)
		const user = result[0]

		if (!user) {
			throw new NotFoundException(`User with email ${email} not found`)
		}

		return this.hydrateOne(user)
	}

	/** SET-9: nobody changes their own role or deactivates themself. */
	private assertNotSelfDemotion(current: UserRow, change: UpdateUserDto) {
		// Legacy role labels count as Admin, as the users contract returns them.
		const currentRole = current.role === "accountant" ? "accountant" : "super_administrator"
		const roleChanged = change.role !== undefined && change.role !== currentRole
		if (roleChanged || (current.isAdmin && change.isAdmin === false))
			throw new BadRequestException("You cannot change your own role.")
		if (change.isSuspended === true && !current.isSuspended)
			throw new BadRequestException("You cannot delete or deactivate your own account.")
	}

	/**
	 * Update a user
	 */
	async update(id: string, updateUserDto: UpdateUserDto & { id?: string }, actorId?: string) {
		// Optional transport fields can be present with undefined values. They are
		// omitted changes, including when deciding which permissions are required.
		updateUserDto = Object.fromEntries(
			Object.entries(updateUserDto).filter(([, value]) => value !== undefined)
		)
		const selfProfileOnly = id === actorId && isSelfProfileChange(updateUserDto)
		const actor = await (
			selfProfileOnly || updateUserDto.clientWorkspaceIds !== undefined
				? requireHomeActor
				: requireCurrentActor
		)(actorId)
		const platformAdmin = isPlatformAdministrator(actor.id)
		if (!platformAdmin && !selfProfileOnly && !isCompanyAdministrator(actor))
			throw new ForbiddenException(
				"Administrative user changes require company administrator access"
			)
		const currentUser = await this.findOne(id)
		if (currentUser.onboardingRequired)
			throw new ForbiddenException("Manage this applicant through onboarding review")
		if (!platformAdmin && !selfProfileOnly) {
			assertManagedCompanyUser(actor, currentUser)
			this.assertCompanyUserInput(actor, updateUserDto)
			const protectedFields = [
				"isAdmin",
				"failedLoginCount",
				"lockedAt",
				"lastLoginAt",
				"dormantFlaggedAt",
				"passwordExpiresAt",
				"mustChangePassword",
			]
			if (protectedFields.some(key => key in updateUserDto))
				throw new ForbiddenException("Security recovery fields require platform approval")
		}
		// An explicit role selection also repairs legacy role/authority mismatches.
		if (updateUserDto.role) {
			updateUserDto = { ...updateUserDto, isAdmin: updateUserDto.role === "super_administrator" }
		}
		if (updateUserDto.name !== undefined) {
			updateUserDto = { ...updateUserDto, name: updateUserDto.name.trim() }
			if (!updateUserDto.name) throw new BadRequestException("Name is required")
		}
		if (updateUserDto.username !== undefined) {
			updateUserDto = { ...updateUserDto, username: updateUserDto.username.trim() }
		}

		if (updateUserDto.email) {
			const normalizedEmail = updateUserDto.email.trim().toLowerCase()
			updateUserDto = { ...updateUserDto, email: normalizedEmail }
			const existingUsers = await this.db
				.select()
				.from(users)
				.where(eq(sql`lower(${users.email})`, normalizedEmail))
				.limit(1)

			if (existingUsers.length > 0 && existingUsers[0]?.id !== id) {
				throw new ConflictException("User with this email already exists")
			}
		}

		const {
			id: _ignoredId,
			clientWorkspaceIds,
			allowedRoutes: allowedRoutesInput,
			restrictedRedirectPath: restrictedRedirectPathInput,
			...changes
		} = updateUserDto
		const nextRole = changes.role ?? currentUser.role
		const roleRoutesChanged = changes.role !== undefined
		const nextAllowedRoutes = this.normalizeRouteAccess(
			nextRole === "super_administrator" && (changes.isAdmin ?? currentUser.isAdmin)
				? COMPANY_ADMIN_APP_ROUTE_PATHS
				: (allowedRoutesInput ??
						(roleRoutesChanged && nextRole === "accountant"
							? currentUser.allowedRoutes.filter(route =>
									ACCOUNTANT_APP_ROUTE_PATHS.includes(route)
								)
							: currentUser.allowedRoutes))
		)
		const nextRestrictedRedirectPath = this.normalizeRestrictedRedirectPath(
			restrictedRedirectPathInput ?? currentUser.restrictedRedirectPath,
			nextAllowedRoutes
		)
		const nextIsSuspended = changes.isSuspended ?? currentUser.isSuspended
		const nextIsAdmin = changes.isAdmin ?? currentUser.isAdmin
		const emailChanged = changes.email !== undefined && changes.email !== currentUser.email
		const previousRoutes = new Set(currentUser.allowedRoutes)
		const pageAccessChanged =
			previousRoutes.size !== new Set(nextAllowedRoutes).size ||
			nextAllowedRoutes.some(route => !previousRoutes.has(route))
		const securityValue = (value: unknown) => (value instanceof Date ? value.getTime() : value)
		const securityChanged = (
			[
				"role",
				"isAdmin",
				"companyId",
				"branchId",
				"isSuspended",
				"lockedAt",
				"mustChangePassword",
				"officeId",
			] as const
		).some(
			key =>
				changes[key] !== undefined &&
				securityValue(changes[key]) !== securityValue(currentUser[key])
		)
		if (
			nextRole === "accountant" &&
			nextAllowedRoutes.some(route => !ACCOUNTANT_APP_ROUTE_PATHS.includes(route))
		)
			throw new ForbiddenException("Accountants cannot be granted user administration pages")
		// SET-10: nobody but a company Admin gains an administrator-only page,
		// whatever role label a legacy account carries.
		if (
			!nextIsAdmin &&
			!isPlatformAdministrator(id) &&
			allowedRoutesInput?.some(
				route => !previousRoutes.has(route) && !ACCOUNTANT_APP_ROUTE_PATHS.includes(route)
			)
		)
			throw new ForbiddenException("Staff cannot be granted administrator-only pages")

		const removesAdministrator =
			currentUser.isAdmin &&
			!currentUser.isSuspended &&
			!currentUser.lockedAt &&
			(!nextIsAdmin ||
				nextIsSuspended ||
				Boolean(changes.lockedAt) ||
				(changes.companyId !== undefined && changes.companyId !== currentUser.companyId) ||
				(currentUser.allowedRoutes.includes(USER_MANAGEMENT_ROUTE) &&
					!nextAllowedRoutes.includes(USER_MANAGEMENT_ROUTE)))

		const updatedUser = await this.db
			.transaction(async tx => {
				if (!selfProfileOnly) await this.assertUserManager(tx, actor)
				const branchChanged =
					changes.branchId !== undefined ||
					changes.role !== undefined ||
					changes.companyId !== undefined ||
					changes.isSuspended === false
				const branchId =
					!selfProfileOnly && branchChanged
						? await this.resolveUserBranch(tx, {
								companyId: changes.companyId ?? currentUser.companyId,
								role: nextRole,
								isAdmin: nextIsAdmin,
								branchId:
									nextIsAdmin && nextRole === "super_administrator"
										? (changes.branchId ?? null)
										: changes.branchId === undefined
											? currentUser.branchId
											: changes.branchId,
							})
						: undefined
				const assignmentFirm =
					clientWorkspaceIds !== undefined ? await this.clientAssignmentFirm(tx, actor) : undefined
				if (removesAdministrator) {
					if (currentUser.companyId) {
						await this.assertAnotherCompanyAdministrator(tx, id, currentUser.companyId)
					} else {
						await this.assertAnotherActiveUserManagementAdmin(id)
					}
				}
				// SET-9: the last active Admin cannot move their own sign-in address; a
				// typo would lock the whole company out.
				if (
					id === actor.id &&
					currentUser.isAdmin &&
					currentUser.companyId &&
					changes.email !== undefined &&
					changes.email !== currentUser.email.toLowerCase()
				) {
					await this.assertAnotherCompanyAdministrator(
						tx,
						id,
						currentUser.companyId,
						"Add another active company Admin before changing your own email."
					)
				}
				// After the last-Admin rule, which keeps its own message.
				if (id === actor.id) this.assertNotSelfDemotion(currentUser, updateUserDto)

				const [row] = await tx
					.update(users)
					.set({
						...changes,
						...(branchId !== undefined ? { branchId } : {}),
						...(emailChanged ? { emailVerified: false } : {}),
						restrictedRedirectPath: nextRestrictedRedirectPath,
						updatedAt: new Date(),
					})
					.where(
						and(
							this.managedUserSnapshot(currentUser),
							!platformAdmin && actor.companyId ? eq(users.companyId, actor.companyId) : undefined
						)
					)
					.returning()

				if (!row) {
					throw new ConflictException(
						"This user changed while you were editing. Reload User Management and try again."
					)
				}
				if (clientWorkspaceIds !== undefined)
					await this.replaceClientWorkspaces(tx, actor, row, clientWorkspaceIds, assignmentFirm!)

				if (pageAccessChanged) {
					await this.replacePageAccess(tx, id, nextAllowedRoutes, actor.id, {
						keepUntouched: true,
					})
				}

				// Invalidate sessions in the same transaction as security or assignment changes.
				if (
					pageAccessChanged ||
					emailChanged ||
					securityChanged ||
					(branchId !== undefined && branchId !== currentUser.branchId)
				) {
					await tx.delete(sessions).where(eq(sessions.userId, id))
				}
				return row
			})
			.catch(rethrowAccountWriteError)

		if (!updatedUser) {
			throw new NotFoundException(`User with ID ${id} not found`)
		}

		const detailsBase = this.buildUserSecurityDetails({
			id: updatedUser.id,
			name: updatedUser.name,
			email: updatedUser.email,
			role: updatedUser.role,
		})
		const auditActorId = actor.id

		if (currentUser.role !== updatedUser.role) {
			await this.securityEventsService.log("role_changed", updatedUser.id, null, null, {
				...detailsBase,
				actorId: auditActorId,
				oldRole: currentUser.role,
				newRole: updatedUser.role,
			})
		}

		if (currentUser.isSuspended !== updatedUser.isSuspended) {
			await this.securityEventsService.log(
				updatedUser.isSuspended ? "account_deactivated" : "account_change",
				updatedUser.id,
				null,
				null,
				{
					...detailsBase,
					actorId: auditActorId,
					action: updatedUser.isSuspended ? "deactivated" : "reactivated",
				}
			)
		}

		if (!currentUser.lockedAt && updatedUser.lockedAt) {
			await this.securityEventsService.log("account_locked", updatedUser.id, null, null, {
				...detailsBase,
				actorId: auditActorId,
				reason: "Locked from user management",
			})
		} else if (currentUser.lockedAt && !updatedUser.lockedAt) {
			await this.securityEventsService.log("account_change", updatedUser.id, null, null, {
				...detailsBase,
				actorId: auditActorId,
				action: "unlocked",
			})
		}

		const changedFields = Object.keys(changes).filter(
			key => !["role", "isSuspended", "lockedAt"].includes(key)
		)
		if (pageAccessChanged) changedFields.push("allowedRoutes")
		if (restrictedRedirectPathInput) changedFields.push("restrictedRedirectPath")
		if (changedFields.length > 0) {
			await this.securityEventsService.log("account_change", updatedUser.id, null, null, {
				...detailsBase,
				actorId: auditActorId,
				action: "updated",
				changedFields,
				allowedRoutes: nextAllowedRoutes,
				restrictedRedirectPath: nextRestrictedRedirectPath,
			})
		}

		return this.hydrateOne(updatedUser)
	}

	/**
	 * Delete a user
	 */
	async remove(id: string, actorId?: string) {
		const actor = await requireCurrentActor(actorId)
		if (actor.id === id)
			throw new BadRequestException("You cannot delete or deactivate your own account.")
		const user = await this.findOne(id)
		assertManagedCompanyUser(actor, user)
		if (user.onboardingRequired)
			throw new ForbiddenException("Manage this applicant through onboarding review")
		if (!isPlatformAdministrator(actor.id)) {
			await this.update(id, { isSuspended: true }, actor.id)
			return { message: "User deactivated; all records were preserved", id }
		}
		await this.db.transaction(async tx => {
			if (user.isAdmin && !user.isSuspended && !user.lockedAt) {
				if (user.companyId) {
					await this.assertAnotherCompanyAdministrator(tx, id, user.companyId)
				} else if (user.allowedRoutes.includes(USER_MANAGEMENT_ROUTE)) {
					await this.assertAnotherActiveUserManagementAdmin(id)
				}
			}
			await tx.insert(securityEvents).values({
				eventType: "account_deleted",
				userId: user.id,
				details: {
					...this.buildUserSecurityDetails(user),
					actorId: actor.id,
					action: "deleted",
				},
			})
			const [deleted] = await tx
				.delete(users)
				.where(this.managedUserSnapshot(user))
				.returning({ id: users.id })
			if (!deleted)
				throw new ConflictException(
					"This user changed while you were editing. Reload User Management and try again."
				)
		})

		return {
			message: "User deleted successfully",
			id,
		}
	}

	/**
	 * Get users by role
	 */
	async findByRole(role: string) {
		const rows = await this.db
			.select()
			.from(users)
			.where(eq(users.role, role as (typeof users.$inferSelect)["role"]))
			.orderBy(desc(users.createdAt))
		return this.hydratePageAccess(rows)
	}

	/**
	 * Reset or change a user's password
	 */
	async resetPassword(id: string, newPassword: string, options: PasswordResetOptions = {}) {
		const actor = await (id === options.actorId ? requireHomeActor : requireCurrentActor)(
			options.actorId,
			{ allowPasswordChangeRequired: true }
		)
		const selfService = actor.id === id
		if (selfService && !options.currentPassword)
			throw new BadRequestException("Current password is required")
		const user = await this.findOne(id)
		if (!selfService) assertManagedCompanyUser(actor, user)
		const account = selfService
			? await this.verifyCurrentPassword(actor.id, options.currentPassword!)
			: await this.getCredentialAccount(id)
		await this.assertPasswordPolicy(newPassword, user)
		await this.ensurePasswordNotReused(id, newPassword, account?.password)
		const hash = await this.hashPassword(newPassword)
		await this.db.transaction(async tx => {
			await this.lockPasswordOwner(tx, id, selfService ? undefined : actor)
			await this.persistPassword(tx, user, hash, account?.password ?? null, {
				mustChangePassword: selfService
					? false
					: !isPlatformAdministrator(actor.id) || options.forceChangeOnNextLogin !== false,
				keepSessionId: selfService ? options.currentSessionId : undefined,
			})
		})
		try {
			await this.emailService.sendPasswordResetEmail(user.email, user.name, actor.name)
		} catch {
			logger.warn(`Password-change notification could not be delivered for user ${id}`)
		}
		await this.securityEventsService.log("password_change", user.id, null, null, {
			...this.buildUserSecurityDetails(user),
			actorId: actor.id,
			action: selfService ? "self-service" : "admin-reset",
		})
		return { message: "Password reset successfully", id }
	}

	private async lockPasswordOwner(
		tx: DbTransaction,
		userId: string,
		actor?: Awaited<ReturnType<typeof requireCurrentActor>>
	) {
		const [owner] = await tx
			.select({ id: users.id, companyId: users.companyId })
			.from(users)
			.where(eq(users.id, userId))
			.for("update")
		if (!owner) throw new BadRequestException("Account is unavailable")
		if (actor) assertManagedCompanyUser(actor, owner)
	}

	/** Password, history, one-use tokens and session expiry share one transaction. */
	private async persistPassword(
		tx: DbTransaction,
		user: UserRow,
		hash: string,
		expectedHash: string | null,
		options: { mustChangePassword: boolean; keepSessionId?: string }
	) {
		const [current] = await tx
			.select()
			.from(accounts)
			.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
			.limit(1)
		if ((current?.password ?? null) !== expectedHash)
			throw new ConflictException("Credentials changed; please try again")
		if (current) {
			await tx
				.update(accounts)
				.set({ password: hash, updatedAt: new Date() })
				.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
		} else {
			await tx
				.insert(accounts)
				.values({ accountId: user.id, providerId: "credential", userId: user.id, password: hash })
		}
		await tx
			.insert(passwordHistory)
			.values({ userId: user.id, passwordHash: hash, createdAt: new Date() })
		await tx
			.update(users)
			.set({
				mustChangePassword: options.mustChangePassword,
				passwordExpiresAt: null,
				failedLoginCount: 0,
				lockedAt: null,
				updatedAt: new Date(),
			})
			.where(eq(users.id, user.id))
		await tx
			.delete(sessions)
			.where(
				options.keepSessionId
					? and(eq(sessions.userId, user.id), ne(sessions.id, options.keepSessionId))
					: eq(sessions.userId, user.id)
			)
		await tx
			.delete(verifications)
			.where(eq(verifications.identifier, `password-reset:${user.email.toLowerCase()}`))
	}

	/** Shared database budget avoids a per-worker throttle bypass; identifiers contain only hashes. */
	private async consumeResetBudget(
		purpose: string,
		key: string,
		limit: number,
		windowMs = 60 * 60 * 1000
	) {
		const identifier = `security-reset-limit:${createHash("sha256").update(`${purpose}:${key}`).digest("hex")}`
		return this.db.transaction(async tx => {
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${identifier}))`)
			const [existing] = await tx
				.select()
				.from(verifications)
				.where(eq(verifications.identifier, identifier))
				.limit(1)
			const now = new Date()
			if (existing && existing.expiresAt > now) {
				const count = Number(existing.value)
				if (!Number.isSafeInteger(count) || count < 0 || count >= limit) {
					return {
						allowed: false,
						retryAfterSeconds: Math.max(
							1,
							Math.ceil((existing.expiresAt.getTime() - now.getTime()) / 1000)
						),
					}
				}
				await tx
					.update(verifications)
					.set({ value: String(count + 1), updatedAt: now })
					.where(eq(verifications.identifier, identifier))
			} else {
				await tx.delete(verifications).where(eq(verifications.identifier, identifier))
				await tx.insert(verifications).values({
					identifier,
					value: "1",
					expiresAt: new Date(now.getTime() + windowMs),
					createdAt: now,
					updatedAt: now,
				})
			}
			return { allowed: true, retryAfterSeconds: 0 }
		})
	}

	async requestForgotPassword(email: string, sourceIp = "unknown") {
		const response = {
			message: "If this address is registered, a password reset link will be sent.",
		}
		const normalizedEmail = email.trim().toLowerCase()
		// Reserve budgets before looking up the account: unknown and registered
		// addresses use identical response messages and quota checks on every worker.
		for (const [purpose, key, limit] of [
			["request-ip", sourceIp, 20],
			["request-global", "all", 200],
			["request-email", normalizedEmail, 3],
		] as const) {
			const budget = await this.consumeResetBudget(purpose, key, limit)
			if (!budget.allowed) throw new PasswordResetRateLimitException(budget.retryAfterSeconds)
		}
		try {
			await this.issuePasswordResetLink(normalizedEmail)
		} catch {
			// Delivery failure must not reveal whether the address exists.
			console.error("Password reset delivery is unavailable")
		}
		return response
	}

	private async issuePasswordResetLink(email: string) {
		const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1)
		if (!user || user.isSuspended) return
		const token = randomBytes(32).toString("hex")
		const tokenHash = createHash("sha256").update(token).digest("hex")
		const identifier = `password-reset:${email.toLowerCase()}`
		const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
		await this.db.transaction(async tx => {
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${identifier}))`)
			await tx.delete(verifications).where(eq(verifications.identifier, identifier))
			await tx.insert(verifications).values({
				identifier,
				value: tokenHash,
				expiresAt,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
		})
		const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3001"
		const resetUrl = `${frontendUrl}/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`
		await this.emailService.sendForgotPasswordLinkEmail(user.email, user.name, resetUrl, expiresAt)
	}

	async completeForgotPassword(
		email: string,
		token: string,
		newPassword: string,
		sourceIp = "unknown"
	) {
		const invalid = () => new BadRequestException("Invalid or expired reset link")
		if (
			!(await this.consumeResetBudget("complete-ip", sourceIp, 20)).allowed ||
			!/^[a-f0-9]{64}$/.test(token)
		)
			throw invalid()
		const normalizedEmail = email.trim().toLowerCase()
		const identifier = `password-reset:${normalizedEmail}`
		const tokenHash = createHash("sha256").update(token).digest("hex")
		await this.db.transaction(async tx => {
			// Lock the user before the token in every credential-change path.
			const [user] = await tx
				.select()
				.from(users)
				.where(eq(users.email, normalizedEmail))
				.for("update")
			if (!user || user.isSuspended) throw invalid()
			const [verification] = await tx
				.select()
				.from(verifications)
				.where(
					and(
						eq(verifications.identifier, identifier),
						eq(verifications.value, tokenHash),
						gt(verifications.expiresAt, new Date())
					)
				)
				.for("update")
			if (!verification) throw invalid()
			await this.assertPasswordPolicy(newPassword, user)
			const [account] = await tx
				.select()
				.from(accounts)
				.where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential")))
				.limit(1)
			await this.ensurePasswordNotReused(user.id, newPassword, account?.password)
			await this.persistPassword(
				tx,
				user,
				await this.hashPassword(newPassword),
				account?.password ?? null,
				{ mustChangePassword: false }
			)
		})
		return { message: "Password has been reset successfully" }
	}

	async getEsign(userId: string, actorId?: string) {
		const actor = await requireHomeActor(actorId)
		if (actor.id !== userId && !isPlatformAdministrator(actor.id))
			throw new ForbiddenException("Signature access denied")
		await this.findOne(userId)

		const result = await this.db
			.select()
			.from(userEsigns)
			.where(eq(userEsigns.userId, userId))
			.limit(1)

		return {
			esign: result[0]?.esign ?? null,
		}
	}

	async setEsign(userId: string, esign: string | null, actorId?: string) {
		const actor = await requireHomeActor(actorId)
		if (actor.id !== userId)
			throw new ForbiddenException("Only the account owner can set their signature")
		if (esign) {
			if (esign.startsWith("data:")) {
				const match = esign.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/)
				if (!match || esign.length > 1_400_000)
					throw new BadRequestException("Use an image signature under 1 MB")
				const bytes = Buffer.from(match[2]!, "base64")
				if (bytes.length > 1024 * 1024 || detectUploadType(bytes)?.mime !== match[1])
					throw new BadRequestException("Invalid signature image")
			} else {
				if (!esign.startsWith("/upload/file?key="))
					throw new BadRequestException("Use an uploaded signature image")
				const url = new URL(esign, "https://storage.invalid")
				const key = url.searchParams.get("key") ?? ""
				if (
					!actor.companyId ||
					url.origin !== "https://storage.invalid" ||
					url.pathname !== "/upload/file" ||
					esign !== `/upload/file?key=${encodeURIComponent(key)}`
				)
					throw new BadRequestException("Use an uploaded signature image")
				assertCompanyStorageKey(key, actor.companyId, actor.id)
				if (
					!key.startsWith(`companies/${actor.companyId}/users/${actor.id}/signatures/`) ||
					!/\.(?:png|jpg|webp)$/.test(key)
				)
					throw new BadRequestException("Use your own uploaded signature image")
			}
		}
		await this.findOne(userId)

		if (!esign) {
			await this.db.delete(userEsigns).where(eq(userEsigns.userId, userId))
			return { esign: null }
		}

		const existing = await this.db
			.select({ id: userEsigns.id })
			.from(userEsigns)
			.where(eq(userEsigns.userId, userId))
			.limit(1)

		if (existing.length > 0) {
			await this.db
				.update(userEsigns)
				.set({
					esign,
					updatedAt: new Date(),
				})
				.where(eq(userEsigns.userId, userId))
		} else {
			await this.db.insert(userEsigns).values({
				userId,
				esign,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
		}

		return { esign }
	}
}
