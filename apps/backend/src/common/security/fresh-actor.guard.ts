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
		if (
			actor.workspaceRole === "viewer" &&
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!isOwnAccountChange &&
			!isWorkspaceManagement
		)
			throw new ForbiddenException("This client workspace is read-only")
		if (
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!actor.isAdmin &&
			!canWriteCompanyAccounting(actor) &&
			!isPlatformAdministrator(actor.id) &&
			!isOwnAccountChange &&
			!isWorkspaceManagement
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
