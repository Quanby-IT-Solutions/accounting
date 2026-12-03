import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Injectable,
	UnauthorizedException,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { fromNodeHeaders } from "better-auth/node"
import { and, eq, gt } from "drizzle-orm"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { sessions } from "@repo/db/schema"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireHomeActor,
} from "./actor-policy"
import { parseWorkspaceBranchHeader, resolveCompanyBranchScope } from "./company-branch-scope"
import { assertActionPageAccess } from "./page-access"
import { REQUIRED_PAGE_ACCESS, type PageAccessRequirement } from "./require-any-page"
import { bindWorkspaceActor } from "./workspace-context"

const WORKSPACE_CHANGED_MESSAGE = "Workspace changed. Reload before continuing."

function isWorkspaceIdentity(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 512 &&
		!/[\u0000-\u0020\u007f,]/.test(value)
	)
}

@Injectable()
export class FreshActorGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	async canActivate(context: ExecutionContext) {
		if (context.getType() !== "http") return true
		if (this.reflector.getAllAndOverride("PUBLIC", [context.getHandler(), context.getClass()]))
			return true
		const request = context.switchToHttp().getRequest()
		const expectedCompanyId = request.headers?.["x-workspace-company-id"]
		const expectedUserId = request.headers?.["x-workspace-user-id"]
		const hasWorkspaceBinding = expectedCompanyId !== undefined || expectedUserId !== undefined
		const session =
			request.session === undefined
				? await getAuth().api.getSession({
						headers: fromNodeHeaders(request.headers ?? {}),
						query: { disableRefresh: true },
					})
				: request.session
		// Authentication and explicit integration guards decide anonymous/optional access.
		if (!session?.user?.id) {
			if (hasWorkspaceBinding) throw new ForbiddenException(WORKSPACE_CHANGED_MESSAGE)
			return true
		}
		// No request actor has been bound yet: this is the fresh account/home identity.
		const homeActor = await requireHomeActor(session.user.id, { allowPasswordChangeRequired: true })
		const [activeSession] = await createDBClient()
			.select({ id: sessions.id, activeCompanyId: sessions.activeCompanyId })
			.from(sessions)
			.where(
				and(
					eq(sessions.id, session.session.id),
					eq(sessions.userId, homeActor.id),
					gt(sessions.expiresAt, new Date())
				)
			)
			.limit(1)
		if (!activeSession) throw new UnauthorizedException("Your session has expired")
		const pathname = String(request.path ?? request.url ?? "")
			.split("?")[0]
			?.replace(/^\/api\/v[1-9]\d*/, "")
		const isWorkspaceManagement = /^\/client-workspaces(?:\/|$)/.test(pathname ?? "")
		const ownPath = `/users/${encodeURIComponent(homeActor.id)}`
		const isPasswordChange = request.method === "POST" && pathname === `${ownPath}/reset-password`
		const isOwnProfileRead =
			request.method === "GET" && (pathname === ownPath || pathname === `${ownPath}/esign`)
		const isOwnSignatureUpload =
			request.method === "POST" &&
			(pathname === "/upload/single" || pathname === "/upload/multiple") &&
			request.query?.folder === "signatures"
		const isOwnAccountChange =
			isPasswordChange ||
			(request.method === "PATCH" && pathname === ownPath) ||
			(request.method === "POST" && pathname === `${ownPath}/esign`) ||
			isOwnSignatureUpload
		let actor = homeActor
		let resolvedWorkspace = false
		try {
			const access = isPlatformAdministrator(homeActor.id)
				? await resolveWorkspaceAccess(createDBClient(), {
						userId: homeActor.id,
						sessionId: activeSession.id,
						homeCompanyId: homeActor.companyId,
						homeRole: homeActor.role,
						homeIsAdmin: homeActor.isAdmin,
					})
				: {
						companyId: homeActor.companyId,
						homeCompanyId: homeActor.companyId,
						role: homeActor.role,
						isAdmin: homeActor.isAdmin,
						isClientWorkspace: false,
						workspaceRole: null,
						isReadOnlyWorkspace: false,
					}
			actor = {
				...homeActor,
				...access,
				branchId: access.isClientWorkspace ? null : homeActor.branchId,
			}
			resolvedWorkspace = true
		} catch (error) {
			if (!(error instanceof WorkspaceAccessError)) throw error
			if (error.statusCode === 401) throw new UnauthorizedException("Your session has expired")
			if (!isWorkspaceManagement && !isOwnProfileRead && !isOwnAccountChange)
				throw new ForbiddenException(
					"This workspace is no longer available. Choose an authorized workspace."
				)
		}
		const workspaceBranchId = parseWorkspaceBranchHeader(request.headers?.["x-workspace-branch-id"])
		if (workspaceBranchId !== undefined) {
			if (!actor.companyId) throw new ForbiddenException("A company assignment is required")
			const scoped = await resolveCompanyBranchScope({
				...actor,
				companyId: actor.companyId,
				workspaceBranchId,
			})
			actor = { ...actor, workspaceBranchId: scoped.branchId }
		}
		// These optional hints bind queued work to the workspace that created it.
		// They grant no access: compare only with the verified session's fresh actor.
		if (
			hasWorkspaceBinding &&
			(!isWorkspaceIdentity(expectedCompanyId) ||
				!isWorkspaceIdentity(expectedUserId) ||
				expectedCompanyId !==
					(isWorkspaceManagement && !resolvedWorkspace && activeSession.activeCompanyId
						? activeSession.activeCompanyId
						: actor.companyId) ||
				expectedUserId !== actor.id)
		) {
			throw new ForbiddenException(WORKSPACE_CHANGED_MESSAGE)
		}
		if (actor.mustChangePassword && !isPasswordChange && !isOwnProfileRead) {
			throw new ForbiddenException("Change your password before continuing")
		}
		// Exporting an existing certificate validates the saved snapshot and writes only an audit.
		const isCreditableCertificateOutput =
			request.method === "POST" &&
			/^\/bir-forms\/creditable-withholding\/[1-9]\d*\/output$/.test(pathname ?? "")
		if (isCreditableCertificateOutput) {
			if (!actor.companyId) throw new ForbiddenException("Company workspace access is required")
			await assertActionPageAccess(
				actor,
				{ routes: ["/accounting/bir-forms/2307-sales", "/accounting/bir-forms/2307-purchases"] },
				request
			)
		}
		// These POST handlers render existing data without saving runs or changing their status.
		const isFinancialStatementPreview =
			request.method === "POST" &&
			(pathname === "/financial-statements/preview" ||
				pathname === "/financial-statements/preview-document" ||
				/^\/financial-statements\/runs\/[1-9]\d*\/export-preview$/.test(pathname ?? ""))
		if (isFinancialStatementPreview) {
			if (!actor.companyId) throw new ForbiddenException("Company workspace access is required")
			await assertActionPageAccess(actor, { routes: ["/accounting/financial-statements"] }, request)
		}
		if (
			actor.workspaceRole === "viewer" &&
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!isOwnAccountChange &&
			!isWorkspaceManagement &&
			!isCreditableCertificateOutput &&
			!isFinancialStatementPreview
		)
			throw new ForbiddenException("This client workspace is read-only")
		// This POST only records an export audit/snapshot; it never changes accounting data.
		// Require the fresh company and BI grant here even if handler metadata is absent.
		const isCompanyBiExport =
			request.method === "POST" && pathname === "/bi-analytics/company-dashboard/export"
		if (isCompanyBiExport) {
			if (!actor.companyId) throw new ForbiddenException("Company workspace access is required")
			await assertActionPageAccess(actor, { routes: ["/accounting/bi-analytics"] }, request)
		}
		if (
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!actor.isAdmin &&
			!canWriteCompanyAccounting(actor) &&
			!isPlatformAdministrator(actor.id) &&
			!isOwnAccountChange &&
			!isWorkspaceManagement &&
			!isCompanyBiExport &&
			!isCreditableCertificateOutput &&
			!isFinancialStatementPreview
		) {
			throw new ForbiddenException("This account has read-only company access")
		}
		if (
			actor.role === "accountant" &&
			!actor.isAdmin &&
			!isPlatformAdministrator(actor.id) &&
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			pathname?.startsWith("/users") &&
			!isOwnAccountChange
		) {
			throw new ForbiddenException("Company administrator access is required for user management")
		}
		const requiredPages = this.reflector.getAllAndOverride<PageAccessRequirement>(
			REQUIRED_PAGE_ACCESS,
			[context.getHandler(), context.getClass()]
		)
		if (requiredPages) await assertActionPageAccess(actor, requiredPages, request)
		request.session = { ...session, user: { ...session.user, ...actor } }
		request.user = request.session.user
		request.currentActor = actor
		bindWorkspaceActor(actor, homeActor, activeSession.id)
		return true
	}
}
