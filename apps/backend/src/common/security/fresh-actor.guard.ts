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
import { getOnboardingAdminAccess } from "@repo/auth/onboarding-admin"
import { createDBClient } from "@repo/db/client"
import { sessions } from "@repo/db/schema"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireHomeActor,
} from "./actor-policy"
import { isBirMonitoringOfficerId, requireBirMonitoringAccess } from "./bir-monitoring-access"
import { parseWorkspaceBranchHeader, resolveCompanyBranchScope } from "./company-branch-scope"
import { assertActionPageAccess } from "./page-access"
import { REQUIRED_PAGE_ACCESS, type PageAccessRequirement } from "./require-any-page"
import { bindWorkspaceActor } from "./workspace-context"

const WORKSPACE_CHANGED_MESSAGE = "Workspace changed. Reload before continuing."
const APPLICANT_DOCUMENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu
const OFFICER_READ_PATHS = new Set([
	"/bir-monitoring/companies",
	"/bir-monitoring/records",
	"/bir-monitoring/export",
	"/bir-monitoring/credit-memo-pdf",
	"/bir-monitoring/issued-invoice",
	"/bir-monitoring/operational-filings",
	"/bir-monitoring/operational-filing",
])

function isWorkspaceIdentity(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 512 &&
		!/[\u0000-\u0020\u007f,]/.test(value)
	)
}

function isApplicantAction(method: string, path: string, userId: string) {
	if (path === "/onboarding/application") return method === "GET" || method === "PUT"
	if (path === "/onboarding/application/submit" || path === "/onboarding/application/documents")
		return method === "POST"

	const prefix =
		method === "GET"
			? `/onboarding/applications/${userId}/documents/`
			: method === "DELETE"
				? "/onboarding/application/documents/"
				: null
	return Boolean(
		prefix && path.startsWith(prefix) && APPLICANT_DOCUMENT_ID.test(path.slice(prefix.length))
	)
}

function isOnboardingReviewAction(method: string, path: string) {
	if (path === "/onboarding/review") return method === "GET"
	const segments = path.split("/")
	const [, module, route, userId, action, documentId] = segments
	if (module !== "onboarding" || !userId || !APPLICANT_DOCUMENT_ID.test(userId)) return false
	if (route === "review") {
		return (
			(method === "GET" && segments.length === 4) ||
			(method === "POST" && action === "decision" && segments.length === 5)
		)
	}
	return (
		method === "GET" &&
		route === "applications" &&
		action === "documents" &&
		segments.length === 6 &&
		!!documentId &&
		APPLICANT_DOCUMENT_ID.test(documentId)
	)
}

@Injectable()
export class FreshActorGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	async canActivate(context: ExecutionContext) {
		if (context.getType() !== "http") return true
		const request = context.switchToHttp().getRequest()
		const pathname = String(request.path ?? request.url ?? "")
			.split("?")[0]
			?.replace(/^\/api\/v[1-9]\d*/, "")
		const isBirMonitoring = /^\/bir-monitoring(?:\/|$)/.test(pathname ?? "")
		if (
			!isBirMonitoring &&
			this.reflector.getAllAndOverride("PUBLIC", [context.getHandler(), context.getClass()])
		)
			return true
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
			if (isBirMonitoring)
				throw new UnauthorizedException("An authenticated officer account is required.")
			if (hasWorkspaceBinding) throw new ForbiddenException(WORKSPACE_CHANGED_MESSAGE)
			return true
		}
		// No request actor has been bound yet: this is the fresh account/home identity.
		const homeActor = await requireHomeActor(session.user.id, { allowPasswordChangeRequired: true })
		if (!session.session?.id) throw new UnauthorizedException("Your session has expired")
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
		if (homeActor.onboardingRequired) {
			if (
				homeActor.emailVerified !== true ||
				homeActor.mustChangePassword ||
				homeActor.companyId !== null ||
				hasWorkspaceBinding ||
				request.headers?.["x-workspace-branch-id"] !== undefined ||
				activeSession.activeCompanyId !== null ||
				!isApplicantAction(request.method, pathname ?? "", homeActor.id)
			) {
				throw new ForbiddenException("Complete onboarding before accessing the workspace.")
			}
			request.session = { ...session, user: { ...session.user, ...homeActor } }
			request.user = request.session.user
			request.currentActor = homeActor
			bindWorkspaceActor(homeActor, homeActor, activeSession.id)
			return true
		}
		const isWorkspaceManagement = /^\/client-workspaces(?:\/|$)/.test(pathname ?? "")
		const ownPath = `/users/${encodeURIComponent(homeActor.id)}`
		const isPasswordChange = request.method === "POST" && pathname === `${ownPath}/reset-password`
		const isOnboardingReview =
			isOnboardingReviewAction(request.method, pathname ?? "") &&
			!isApplicantAction(request.method, pathname ?? "", homeActor.id)
		const administration = getOnboardingAdminAccess(homeActor.id)
		if (administration.isOnboardingAdmin) {
			const isOwnProfile = request.method === "GET" && pathname === ownPath
			if (
				hasWorkspaceBinding ||
				request.headers?.["x-workspace-branch-id"] !== undefined ||
				(!isOnboardingReview && !isOwnProfile && !isPasswordChange)
			) {
				throw new ForbiddenException("Onboarding administrators can only review applications.")
			}
			if (homeActor.mustChangePassword && !isOwnProfile && !isPasswordChange)
				throw new ForbiddenException("Change your password before continuing")
			const reviewer = {
				...homeActor,
				companyId: null,
				branchId: null,
				isAdmin: false,
				role: "accountant" as const,
			}
			request.session = { ...session, user: { ...session.user, ...reviewer, ...administration } }
			request.user = request.session.user
			request.currentActor = reviewer
			bindWorkspaceActor(reviewer, reviewer, activeSession.id)
			return true
		}
		if (isOnboardingReview && !administration.canReviewOnboarding) {
			throw new ForbiddenException("Onboarding administrator access is required.")
		}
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
		const isNoticeAcknowledgement =
			hasWorkspaceBinding &&
			request.method === "POST" &&
			/^\/service-notices\/[1-9]\d{0,18}\/acknowledge$/.test(pathname ?? "")
		if (isBirMonitoring) {
			const isOfficerRead = request.method === "GET" && OFFICER_READ_PATHS.has(pathname ?? "")
			const contentType: unknown = request.headers?.["content-type"]
			const isFilingAcknowledgment =
				request.method === "POST" &&
				pathname === "/bir-monitoring/operational-filing-acknowledgment" &&
				typeof contentType === "string" &&
				contentType.split(";", 1)[0]?.trim().toLowerCase() === "application/json"
			if (!isOfficerRead && !isFilingAcknowledgment)
				throw new ForbiddenException("This BIR monitoring action is not available.")
			if (
				hasWorkspaceBinding ||
				request.headers?.["x-workspace-branch-id"] !== undefined ||
				activeSession.activeCompanyId !== null
			)
				throw new ForbiddenException(
					"Use the dedicated officer session without a taxpayer workspace selection."
				)
			const { actor: officer } = await requireBirMonitoringAccess(homeActor.id)
			request.session = { ...session, user: { ...session.user, ...officer } }
			request.user = request.session.user
			request.currentActor = officer
			bindWorkspaceActor(officer, officer, activeSession.id)
			return true
		}
		const isDedicatedOfficer = isBirMonitoringOfficerId(homeActor.id)
		if (isDedicatedOfficer && !isOwnProfileRead && !isOwnAccountChange)
			throw new ForbiddenException("Dedicated officer accounts cannot enter taxpayer workspaces.")
		let actor = homeActor
		let resolvedWorkspace = false
		if (!isDedicatedOfficer) {
			try {
				const access = await resolveWorkspaceAccess(createDBClient(), {
					userId: homeActor.id,
					sessionId: activeSession.id,
					homeCompanyId: homeActor.companyId,
					homeRole: homeActor.role,
					homeIsAdmin: homeActor.isAdmin,
				})
				actor = {
					...homeActor,
					...access,
					branchId: access.isClientWorkspace ? null : homeActor.branchId,
				}
				resolvedWorkspace = true
			} catch (error) {
				if (!(error instanceof WorkspaceAccessError)) throw error
				actor = { ...homeActor, isFirmAdmin: error.isFirmAdmin }
				if (error.statusCode === 401) throw new UnauthorizedException("Your session has expired")
				if (!isWorkspaceManagement && !isOwnProfileRead && !isOwnAccountChange)
					throw new ForbiddenException(
						"This workspace is no longer available. Choose an authorized workspace."
					)
			}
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
			!isNoticeAcknowledgement &&
			!isWorkspaceManagement
		)
			throw new ForbiddenException("This client workspace is read-only")
		if (
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!actor.isAdmin &&
			!canWriteCompanyAccounting(actor) &&
			!isPlatformAdministrator(actor.id) &&
			!isOwnAccountChange &&
			!isNoticeAcknowledgement &&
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
