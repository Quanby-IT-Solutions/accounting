import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	UnauthorizedException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, eq, getTableColumns, gt, inArray, isNull, or, sql } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import {
	auditLogs,
	companies,
	companyOnboardingProgress,
	companyWorkspaceMemberships,
	sessions,
	users,
} from "@repo/db/schema"
import {
	firmOriginClientCondition,
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
	type CompanyWorkspaceRole,
} from "@repo/db/workspace-access"

import {
	isPlatformAdministrator,
	requireHomeActor,
	type CurrentActor,
} from "@/common/security/actor-policy"

import { ensureWalkInCustomer } from "../workspace-data/walk-in-customer"

type Client = Pick<DBClient, "select" | "insert" | "update" | "delete" | "execute">
type Home = typeof companies.$inferSelect

@Injectable()
export class ClientWorkspacesService {
	private readonly db = createDBClient()

	private async identity(userId: string) {
		return requireHomeActor(userId)
	}
	private async home(actor: CurrentActor, db: Client = this.db) {
		if (!actor.companyId) return null
		const [home] = await db
			.select()
			.from(companies)
			.where(eq(companies.id, actor.companyId))
			.limit(1)
		return home ?? null
	}
	private canManage(actor: CurrentActor, home: Home | null) {
		return Boolean(
			isPlatformAdministrator(actor.id) &&
			actor.isAdmin &&
			home &&
			!home.managingFirmCompanyId &&
			home.workspaceStatus === "active"
		)
	}
	private canCreateManagedClient(actor: CurrentActor, home: Home | null) {
		return Boolean(
			isPlatformAdministrator(actor.id) &&
			home &&
			!home.managingFirmCompanyId &&
			home.workspaceStatus === "active" &&
			["business", "accounting_firm"].includes(home.workspaceType) &&
			(actor.isAdmin || actor.role === "accountant")
		)
	}
	private async firmOriginClients(home: Home) {
		return this.db.select().from(companies).where(firmOriginClientCondition(companies, home.id))
	}
	private canCreate(actor: CurrentActor) {
		return (
			!actor.isSuspended &&
			!actor.lockedAt &&
			!actor.mustChangePassword &&
			(isPlatformAdministrator(actor.id) ||
				(!actor.companyId && actor.isAdmin && actor.role === "super_administrator"))
		)
	}
	private async creationOwner(actor: CurrentActor, db: Client) {
		if (!this.canCreate(actor))
			throw new ForbiddenException(
				"Additional company creation requires explicit platform administrator access."
			)
		const home = await this.home(actor, db)
		// Serialize the one-time first-company claim against concurrent creation.
		// Assigned clients require a separate, explicit platform grant.
		const [fresh] = await db
			.select({ id: users.id })
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					actor.companyId ? eq(users.companyId, actor.companyId) : isNull(users.companyId),
					eq(users.role, actor.role),
					eq(users.isAdmin, actor.isAdmin),
					eq(users.isSuspended, false),
					isNull(users.lockedAt),
					eq(users.mustChangePassword, false)
				)
			)
			.for(actor.companyId ? "share" : "update")
		if (!fresh) throw new ForbiddenException("Your account changed. Reload before continuing.")
		// Explicit client creation enables management under an active root company.
		// This grants no authority over the home firm or other clients.
		if (!this.canCreateManagedClient(actor, home)) return null
		const [lockedHome] = await db
			.select()
			.from(companies)
			.where(eq(companies.id, home!.id))
			.for("update")
		if (!this.canCreateManagedClient(actor, lockedHome ?? null))
			throw new ForbiddenException("Your home company is unavailable for client creation.")
		return lockedHome!
	}

	private async manager(userId: string, db: Client = this.db, lock = false) {
		const actor = await this.identity(userId)
		if (!isPlatformAdministrator(actor.id))
			throw new ForbiddenException(
				"Client management requires explicit platform administrator access."
			)
		const home = await this.home(actor, db)
		if (!this.canManage(actor, home))
			throw new ForbiddenException(
				"A home-company administrator is required to manage client workspaces."
			)
		if (lock) {
			const [fresh] = await db
				.select({ id: users.id })
				.from(users)
				.where(
					and(
						eq(users.id, actor.id),
						eq(users.companyId, home!.id),
						eq(users.isAdmin, true),
						eq(users.isSuspended, false),
						isNull(users.lockedAt),
						eq(users.mustChangePassword, false)
					)
				)
				.for("share")
			if (!fresh)
				throw new ForbiddenException(
					"Home-company administrator access changed. Reload before continuing."
				)
			const [lockedHome] = await db
				.select()
				.from(companies)
				.where(eq(companies.id, home!.id))
				.for("update")
			if (!this.canManage(actor, lockedHome ?? null))
				throw new ForbiddenException("The firm workspace is unavailable.")
		}
		return { actor, home: home! }
	}
	private async managedCompany(id: string, home: Home, db: Client = this.db) {
		const [company] = await db
			.select()
			.from(companies)
			.where(and(eq(companies.id, id), eq(companies.managingFirmCompanyId, home.id)))
			.limit(1)
		if (!company || company.workspaceStatus === "deleted")
			throw new NotFoundException("Client workspace not found in this firm.")
		return company
	}
	private accessInput(actor: CurrentActor, sessionId: string) {
		return {
			userId: actor.id,
			sessionId,
			homeCompanyId: actor.companyId,
			homeRole: actor.role,
			homeIsAdmin: actor.isAdmin,
		}
	}
	private accessError(error: unknown): never {
		if (error instanceof WorkspaceAccessError) {
			if (error.statusCode === 401) throw new UnauthorizedException("Your session has expired")
			throw new ForbiddenException("You do not have access to this client workspace.")
		}
		throw error
	}
	private async audit(
		db: Client,
		actor: CurrentActor,
		companyId: string,
		action: "create" | "update" | "delete",
		activity: string,
		details: Record<string, unknown>
	) {
		await db.insert(auditLogs).values({
			companyId,
			userId: actor.id,
			userName: actor.name,
			action,
			module: "client-workspaces",
			entityName: "Client workspace",
			entityId: companyId,
			activity,
			newValues: { homeCompanyId: actor.companyId, ...details },
		})
	}

	private async invoiceCounts(ids: string[], staff?: CurrentActor) {
		if (!ids.length) return new Map<string, number>()
		const branchScope = staff
			? sql`AND EXISTS (SELECT 1 FROM users u JOIN branches b ON b.id=u.branch_id
			WHERE u.id=${staff.id} AND u.company_id=i.company_id AND b.company_id=i.company_id
			AND b.is_active=true AND b.status='active' AND b.id=i.branch_id)`
			: sql``
		const result = await this.db.execute<{ companyId: string; count: number }>(sql`
			SELECT i.company_id AS "companyId", count(*)::int AS count FROM sales_invoice i
			WHERE i.company_id IN (${sql.join(
				ids.map(id => sql`${id}`),
				sql`, `
			)}) ${branchScope}
			GROUP BY i.company_id`)
		const rows = Array.isArray(result) ? result : result.rows
		return new Map(rows.map(row => [row.companyId, row.count]))
	}
	private async firmDirectory(actor: CurrentActor, home: Home, sessionId: string) {
		let activeCompanyId: string | null = null
		try {
			const access = await resolveWorkspaceAccess(this.db, this.accessInput(actor, sessionId))
			if (!access.isFirmAdmin) throw new ForbiddenException("Firm access is no longer available.")
			activeCompanyId = access.companyId
		} catch (error) {
			if (!(error instanceof WorkspaceAccessError) || !error.isFirmAdmin) this.accessError(error)
		}
		const result = await this.db.execute<{
			id: string
			name: string
			tradeName: string | null
			tin: string
			invoiceCount: number
			onboardingFinished: boolean
		}>(sql`
			SELECT seller.id, seller.legal_name AS name, seller.trade_name AS "tradeName", seller.tin,
				(SELECT count(*)::int FROM sales_invoice i WHERE i.company_id=seller.id) AS "invoiceCount",
				(progress.finished_at IS NOT NULL) AS "onboardingFinished"
			FROM sessions s JOIN users u ON u.id=s.user_id JOIN companies firm ON firm.id=u.company_id
			JOIN companies seller ON (seller.id=firm.id OR
				(seller.managing_firm_company_id=firm.id AND seller.workspace_type='business'))
			LEFT JOIN company_onboarding_progress progress ON progress.company_id=seller.id
			WHERE s.id=${sessionId} AND s.expires_at>now() AND u.id=${actor.id} AND u."isAdmin"
				AND NOT u.is_suspended AND u.locked_at IS NULL AND firm.id=${home.id}
				AND firm.workspace_type='accounting_firm' AND firm.workspace_status='active'
				AND seller.workspace_status='active'
			ORDER BY (seller.id=firm.id) DESC,seller.legal_name,seller.id
		`)
		const rows = Array.isArray(result) ? result : result.rows
		if (!rows.length) throw new ForbiddenException("Firm access is no longer available.")
		const workspaces = rows.map(row => ({
			...row,
			tin: row.tin.startsWith("PENDING:") ? "" : row.tin,
			isHome: row.id === home.id,
			role: "administrator" as const,
			canEnter: true,
			isArchived: false,
			canManage: false,
			canDelete: false,
		}))
		const activeClientCount = workspaces.filter(row => !row.isHome).length
		return {
			homeCompanyId: home.id,
			activeCompanyId,
			canManage: false,
			canCreate: false,
			canSelectClients: true,
			portfolioInvoiceCount: workspaces.reduce((sum, row) => sum + row.invoiceCount, 0),
			creationScope: "standalone" as const,
			selectorPolicy: {
				visible: activeClientCount > 0,
				mode: "firm_admin" as const,
				activeClientCount,
			},
			firm: { id: home.id, name: home.legalName || home.tradeName, enabled: true },
			workspaces,
			staff: [],
		}
	}
	async list(userId: string, sessionId: string) {
		const actor = await this.identity(userId)
		const home = await this.home(actor)
		if (!isPlatformAdministrator(actor.id)) {
			if (
				home?.workspaceType === "accounting_firm" &&
				home.workspaceStatus === "active" &&
				actor.isAdmin
			)
				return this.firmDirectory(actor, home, sessionId)
			const counts = await this.invoiceCounts(
				home?.workspaceStatus === "active" ? [home.id] : [],
				actor.isAdmin ? undefined : actor
			)
			const invoiceCount = home ? (counts.get(home.id) ?? 0) : 0
			const role = actor.isAdmin ? ("administrator" as const) : ("accountant" as const)
			return {
				homeCompanyId: actor.companyId,
				activeCompanyId: actor.companyId,
				canManage: false,
				canCreate: this.canCreate(actor),
				canSelectClients: false,
				portfolioInvoiceCount: invoiceCount,
				creationScope: "standalone" as const,
				selectorPolicy: { visible: false, mode: "hidden" as const, activeClientCount: 0 },
				firm: home ? { id: home.id, name: home.legalName || home.tradeName, enabled: false } : null,
				workspaces: home
					? [
							{
								id: home.id,
								invoiceCount,
								name: home.legalName || home.tradeName,
								tradeName: home.tradeName,
								tin: home.tin.startsWith("PENDING:") ? "" : home.tin,
								role,
								isHome: true,
								isArchived: home.workspaceStatus === "archived",
								canManage: false,
								canDelete: false,
								onboardingFinished: false,
								canEnter: home.workspaceStatus === "active",
							},
						]
					: [],
				staff: [],
			}
		}
		let activeCompanyId: string | null = null
		try {
			activeCompanyId = (await resolveWorkspaceAccess(this.db, this.accessInput(actor, sessionId)))
				.companyId
		} catch (error) {
			if (!(error instanceof WorkspaceAccessError) || error.statusCode === 401)
				this.accessError(error)
		}
		const canManage = this.canManage(actor, home)
		const canCreate = this.canCreate(actor)
		const firmClients = home
			? await this.db
					.select()
					.from(companies)
					.where(
						or(
							eq(companies.managingFirmCompanyId, home.id),
							canManage
								? sql`${companies.workspaceType}='business' AND EXISTS (SELECT 1 FROM companies parent
				WHERE parent.id=${companies.managingFirmCompanyId} AND parent.managing_firm_company_id=${home.id}
				AND parent.workspace_type='accounting_firm' AND parent.workspace_status='active')`
								: undefined
						)
					)
			: []
		const originClients =
			canManage && home && ["business", "accounting_firm"].includes(home.workspaceType)
				? await this.firmOriginClients(home)
				: []
		const originIds = new Set(originClients.map(company => company.id))
		const clientManagementEnabled = Boolean(
			home &&
			!home.managingFirmCompanyId &&
			home.workspaceStatus === "active" &&
			(home.workspaceType === "accounting_firm" ||
				(home.workspaceType === "business" &&
					(firmClients.some(company => company.workspaceType === "business") ||
						originClients.length > 0)))
		)
		const personalCandidates = await this.db
			.select(getTableColumns(companies))
			.from(companyWorkspaceMemberships)
			.innerJoin(companies, eq(companyWorkspaceMemberships.companyId, companies.id))
			.where(
				and(
					eq(companyWorkspaceMemberships.userId, actor.id),
					eq(companyWorkspaceMemberships.role, "administrator"),
					eq(companies.createdById, actor.id),
					isNull(companies.managingFirmCompanyId),
					inArray(companies.workspaceType, ["business", "accounting_firm"])
				)
			)
		const candidates = [
			...new Map(
				[...(home ? [home] : []), ...firmClients, ...originClients, ...personalCandidates].map(
					company => [company.id, company]
				)
			).values(),
		].filter(company => company.workspaceStatus !== "deleted")
		const ids = candidates.map(company => company.id)
		const memberships = ids.length
			? await this.db
					.select()
					.from(companyWorkspaceMemberships)
					.where(
						and(
							eq(companyWorkspaceMemberships.userId, actor.id),
							inArray(companyWorkspaceMemberships.companyId, ids)
						)
					)
			: []
		const roles = new Map(memberships.map(member => [member.companyId, member.role]))
		const isPersonal = (company: Home) =>
			company.id !== home?.id &&
			company.createdById === actor.id &&
			company.managingFirmCompanyId === null &&
			["business", "accounting_firm"].includes(company.workspaceType) &&
			roles.get(company.id) === "administrator"
		const isOrigin = (company: Home) =>
			originIds.has(company.id) &&
			company.managingFirmCompanyId === null &&
			company.workspaceType === "business"
		const progress = ids.length
			? await this.db
					.select({
						companyId: companyOnboardingProgress.companyId,
						finishedAt: companyOnboardingProgress.finishedAt,
					})
					.from(companyOnboardingProgress)
					.where(inArray(companyOnboardingProgress.companyId, ids))
			: []
		const finished = new Set(progress.filter(row => row.finishedAt).map(row => row.companyId))
		const homeRole: CompanyWorkspaceRole = actor.isAdmin
			? "administrator"
			: actor.role === "accountant"
				? "accountant"
				: "viewer"
		const firmIds = new Set(firmClients.map(company => company.id))
		const workspaces = candidates
			.filter(
				company =>
					company.id === home?.id ||
					isPersonal(company) ||
					isOrigin(company) ||
					(firmIds.has(company.id) && (canManage || roles.has(company.id)))
			)
			.map(company => {
				const isHome = company.id === home?.id
				const personal = isPersonal(company)
				const role = isHome
					? homeRole
					: personal || isOrigin(company) || (canManage && firmIds.has(company.id))
						? ("administrator" as const)
						: (roles.get(company.id) ?? null)
				const isArchived = company.workspaceStatus === "archived"
				return {
					id: company.id,
					name: company.legalName || company.tradeName || "Untitled client",
					tradeName: company.tradeName,
					tin: company.tin.startsWith("PENDING:") ? "" : company.tin,
					role,
					isHome,
					isArchived,
					canManage: Boolean(
						!isHome && canManage && home && company.managingFirmCompanyId === home.id
					),
					canDelete: Boolean(
						!isHome &&
						canManage &&
						home &&
						company.workspaceType === "business" &&
						(company.managingFirmCompanyId === home.id || isOrigin(company))
					),
					onboardingFinished: finished.has(company.id),
					canEnter:
						company.workspaceStatus === "active" &&
						(personal ||
							Boolean(
								home &&
								home.workspaceStatus === "active" &&
								(isHome ||
									(Boolean(role) &&
										clientManagementEnabled &&
										(company.workspaceType === "business" ||
											(canManage &&
												company.workspaceType === "accounting_firm" &&
												company.managingFirmCompanyId === home.id))))
							)),
				}
			})
		const staff = canManage
			? await this.db
					.select({ id: users.id, name: users.name, email: users.email })
					.from(users)
					.where(
						and(eq(users.companyId, home!.id), eq(users.isSuspended, false), isNull(users.lockedAt))
					)
			: []
		const activeClientCount = workspaces.filter(
			workspace => !workspace.isHome && workspace.canEnter
		).length
		// Only existing firm assignments participate in the sole-client resolver
		// policy. Adding a personal root must not hide or change the current home.
		const managedActiveClientCount = workspaces.filter(
			workspace => !workspace.isHome && workspace.canEnter && firmIds.has(workspace.id)
		).length
		const selectorMode = !clientManagementEnabled
			? "hidden"
			: canManage
				? "firm_admin"
				: actor.role === "accountant"
					? "accountant"
					: "hidden"
		if (selectorMode === "accountant" && managedActiveClientCount === 1) {
			const homeWorkspace = workspaces.find(workspace => workspace.isHome)
			if (homeWorkspace) homeWorkspace.canEnter = false
		}
		const counts = await this.invoiceCounts(
			workspaces.filter(row => row.canEnter).map(row => row.id)
		)
		return {
			homeCompanyId: home?.id ?? null,
			activeCompanyId,
			canManage,
			canCreate,
			canSelectClients: selectorMode !== "hidden",
			portfolioInvoiceCount: [...counts.values()].reduce((sum, count) => sum + count, 0),
			creationScope: this.canCreateManagedClient(actor, home)
				? ("firm" as const)
				: ("standalone" as const),
			selectorPolicy: {
				visible:
					selectorMode === "firm_admin"
						? activeClientCount > 0
						: selectorMode === "accountant" && activeClientCount > 1,
				mode: selectorMode,
				activeClientCount,
			},
			firm: home
				? {
						id: home.id,
						name: home.legalName || home.tradeName,
						enabled: clientManagementEnabled,
					}
				: null,
			workspaces: workspaces.map(row => ({ ...row, invoiceCount: counts.get(row.id) ?? 0 })),
			staff,
		}
	}

	async create(userId: string, input: { legalName: string; tradeName?: string; tin?: string }) {
		const legalName = input.legalName.trim(),
			tradeName = input.tradeName?.trim() || legalName
		if (!legalName || legalName.length > 200 || tradeName.length > 200)
			throw new BadRequestException("Enter a client legal name of at most 200 characters.")
		const suppliedTin = input.tin?.trim() ?? ""
		const digits = suppliedTin.replace(/\D/g, "")
		if (suppliedTin && (!/^[\d\s-]+$/.test(suppliedTin) || ![9, 12, 14].includes(digits.length)))
			throw new BadRequestException(
				"Enter a valid client TIN, or leave it blank until Company Profile is ready."
			)
		// Resolve the verified home actor before acquiring a transaction connection.
		// All subsequent account/company rechecks use the locked transaction.
		const actor = await this.identity(userId)
		try {
			return await this.db.transaction(async tx => {
				const home = await this.creationOwner(actor, tx)
				if (suppliedTin) {
					await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`client-tin:${digits}`}))`)
					const existing = await tx
						.select({ id: companies.id })
						.from(companies)
						.where(sql`regexp_replace(${companies.tin}, '[^0-9]', '', 'g') = ${digits}`)
						.limit(1)
					if (existing.length)
						throw new ConflictException(
							"This TIN already belongs to a company workspace. Existing companies cannot be claimed here."
						)
				}
				const id = randomUUID()
				if (home && home.workspaceType === "business")
					await tx
						.update(companies)
						.set({ workspaceType: "accounting_firm", updatedAt: new Date() })
						.where(eq(companies.id, home.id))
				await tx.insert(companies).values({
					id,
					legalName,
					tradeName,
					tin: suppliedTin || `PENDING:${id}`,
					rdoCode: "",
					birCertificateOfRegistrationNo: "",
					businessAddress: "",
					registeredEmail: "",
					registeredPhone: "",
					managingFirmCompanyId: home?.id ?? null,
					workspaceType: "business",
					workspaceStatus: "active",
					status: "draft",
					accountsInitializedAt: null,
					taxCodesInitializedAt: null,
					createdById: actor.id,
				})
				if (!actor.companyId && !isPlatformAdministrator(actor.id)) {
					await tx
						.update(users)
						.set({ companyId: id, branchId: null, updatedAt: new Date() })
						.where(and(eq(users.id, actor.id), isNull(users.companyId)))
				}
				await ensureWalkInCustomer(tx, id, actor.id)
				await tx.insert(companyOnboardingProgress).values({ companyId: id, updatedById: actor.id })
				await tx.insert(companyWorkspaceMemberships).values({
					companyId: id,
					userId: actor.id,
					role: "administrator",
					grantedByUserId: actor.id,
				})
				await this.audit(tx, actor, id, "create", "Created a separate client workspace", {
					managingFirmCompanyId: home?.id ?? null,
				})
				return { companyId: id }
			})
		} catch (error) {
			const failure = error as { code?: string; cause?: { code?: string } }
			if (failure.code === "23505" || failure.cause?.code === "23505")
				throw new ConflictException("A company with this TIN already exists.")
			throw error
		}
	}

	async switch(userId: string, sessionId: string, companyId: string) {
		const actor = await this.identity(userId)
		return this.db.transaction(async tx => {
			const [current] = await tx
				.select()
				.from(sessions)
				.where(
					and(
						eq(sessions.id, sessionId),
						eq(sessions.userId, userId),
						gt(sessions.expiresAt, new Date())
					)
				)
				.for("update")
			if (!current) throw new UnauthorizedException("Your session has expired")
			let access
			try {
				access = await resolveCompanyWorkspaceAccess(tx, {
					...this.accessInput(actor, sessionId),
					companyId,
				})
			} catch (error) {
				this.accessError(error)
			}
			if (!access!.companyId) throw new ForbiddenException("This workspace is unavailable.")
			await tx
				.update(sessions)
				.set({
					activeCompanyId: companyId === actor.companyId ? null : companyId,
					updatedAt: new Date(),
				})
				.where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
			await this.audit(
				tx,
				actor,
				companyId,
				"update",
				"Switched active workspace for this session",
				{
					previousCompanyId: current.activeCompanyId ?? actor.companyId,
					activeCompanyId: companyId,
					sessionId,
				}
			)
			const [progress] = await tx
				.select({ finishedAt: companyOnboardingProgress.finishedAt })
				.from(companyOnboardingProgress)
				.where(eq(companyOnboardingProgress.companyId, companyId))
				.limit(1)
			return {
				companyId,
				redirectTo:
					access!.isAdmin && !progress?.finishedAt
						? "/accounting/company-profile?setup=1"
						: "/dashboard",
			}
		})
	}

	async members(userId: string, companyId: string) {
		const { home } = await this.manager(userId)
		await this.managedCompany(companyId, home)
		const members = await this.db
			.select({
				userId: users.id,
				name: users.name,
				email: users.email,
				role: companyWorkspaceMemberships.role,
			})
			.from(companyWorkspaceMemberships)
			.innerJoin(users, eq(companyWorkspaceMemberships.userId, users.id))
			.where(
				and(eq(companyWorkspaceMemberships.companyId, companyId), eq(users.companyId, home.id))
			)
		return { members }
	}
	async assign(
		userId: string,
		companyId: string,
		memberUserId: string,
		role: CompanyWorkspaceRole
	) {
		return this.db.transaction(async tx => {
			const { actor, home } = await this.manager(userId, tx, true)
			await this.managedCompany(companyId, home, tx)
			const [staff] = await tx
				.select({ id: users.id })
				.from(users)
				.where(
					and(
						eq(users.id, memberUserId),
						eq(users.companyId, home.id),
						eq(users.isSuspended, false),
						isNull(users.lockedAt)
					)
				)
				.for("share")
			if (!staff) throw new NotFoundException("Staff member not found in this firm.")
			await tx
				.insert(companyWorkspaceMemberships)
				.values({ companyId, userId: memberUserId, role, grantedByUserId: actor.id })
				.onConflictDoUpdate({
					target: [companyWorkspaceMemberships.companyId, companyWorkspaceMemberships.userId],
					set: { role, grantedByUserId: actor.id, updatedAt: new Date() },
				})
			await this.audit(tx, actor, companyId, "update", "Assigned client workspace access", {
				memberUserId,
				role,
			})
			return { ok: true }
		})
	}
	async revoke(userId: string, companyId: string, memberUserId: string) {
		return this.db.transaction(async tx => {
			const { actor, home } = await this.manager(userId, tx, true)
			await this.managedCompany(companyId, home, tx)
			await tx
				.delete(companyWorkspaceMemberships)
				.where(
					and(
						eq(companyWorkspaceMemberships.companyId, companyId),
						eq(companyWorkspaceMemberships.userId, memberUserId)
					)
				)
			await this.audit(tx, actor, companyId, "delete", "Revoked client workspace access", {
				memberUserId,
			})
			return { ok: true }
		})
	}
	async setStatus(userId: string, companyId: string, status: "active" | "archived") {
		return this.db.transaction(async tx => {
			const { actor, home } = await this.manager(userId, tx, true)
			await this.managedCompany(companyId, home, tx)
			await tx
				.update(companies)
				.set({ workspaceStatus: status, updatedAt: new Date() })
				.where(and(eq(companies.id, companyId), eq(companies.managingFirmCompanyId, home.id)))
			await this.audit(tx, actor, companyId, "update", "Changed client workspace availability", {
				status,
			})
			return { ok: true, status }
		})
	}

	async remove(userId: string, sessionId: string, companyId: string, confirmationName: string) {
		return this.db.transaction(async tx => {
			// Match switch(): lock the caller session before any company row.
			const [session] = await tx
				.select({ id: sessions.id, activeCompanyId: sessions.activeCompanyId })
				.from(sessions)
				.where(
					and(
						eq(sessions.id, sessionId),
						eq(sessions.userId, userId),
						gt(sessions.expiresAt, new Date())
					)
				)
				.for("update")
			if (!session) throw new UnauthorizedException("Your session has expired")
			const { actor, home } = await this.manager(userId, tx, true)
			if (companyId === home.id)
				throw new BadRequestException("Your home company workspace cannot be deleted.")
			const [company] = await tx
				.select()
				.from(companies)
				.where(
					and(
						eq(companies.id, companyId),
						eq(companies.workspaceType, "business"),
						or(
							eq(companies.managingFirmCompanyId, home.id),
							firmOriginClientCondition(companies, home.id)
						)
					)
				)
				.limit(1)
				.for("update")
			if (!company) throw new NotFoundException("Client workspace not found in this company.")
			if (
				confirmationName.trim() !==
				(company.legalName || company.tradeName || "Untitled client").trim()
			)
				throw new ConflictException("The client name changed. Reload and confirm its current name.")
			if (company.workspaceStatus === "deleted") return { ok: true }
			if (session.activeCompanyId === companyId)
				throw new ConflictException("Switch to your home company before deleting this client.")
			// Users retain their home company, and nested workspace trees cannot be
			// removed through this client-only action. No account or record is deleted.
			const [homeUser] = await tx
				.select({ id: users.id })
				.from(users)
				.where(eq(users.companyId, companyId))
				.limit(1)
				.for("share")
			if (homeUser)
				throw new ConflictException("This client is a user's home company and cannot be deleted.")
			const [child] = await tx
				.select({ id: companies.id })
				.from(companies)
				.where(eq(companies.managingFirmCompanyId, companyId))
				.limit(1)
				.for("share")
			if (child)
				throw new ConflictException("This client manages other workspaces and cannot be deleted.")
			await tx
				.update(companies)
				.set({ workspaceStatus: "deleted", updatedAt: new Date() })
				.where(eq(companies.id, companyId))
			await this.audit(tx, actor, companyId, "delete", "Deleted client workspace", {
				previousStatus: company.workspaceStatus,
				status: "deleted",
				recordsRetained: true,
			})
			return { ok: true }
		})
	}
}
