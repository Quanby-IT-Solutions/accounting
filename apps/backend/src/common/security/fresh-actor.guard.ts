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
import { canViewSystemData, getOnboardingAdminAccess } from "@repo/auth/onboarding-admin"
import { ApplicantUserIdSchema } from "@repo/contracts/applicant-onboarding"
import { createDBClient } from "@repo/db/client"
import { sessions } from "@repo/db/schema"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireHomeActor,
} from "./actor-policy"
import {
	AUDIT_PAGE_DENIAL,
	recordPageDenial,
	type PageDenialAudit,
	type PageDenialReason,
} from "./audit-page-denial"
import { isBirMonitoringOfficerId, requireBirMonitoringAccess } from "./bir-monitoring-access"
import { parseWorkspaceBranchHeader, resolveCompanyBranchScope } from "./company-branch-scope"
import { assertActionPageAccess, requirementApplies } from "./page-access"
import { REQUIRED_PAGE_ACCESS, type PageAccessRequirement } from "./require-any-page"
import { isSelfProfileChange } from "./self-profile"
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

/** Better Auth's APIError for a session it refuses (status "UNAUTHORIZED", statusCode 401). */
function isUnauthorizedAuthError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false
	const { statusCode, status } = error as { statusCode?: unknown; status?: unknown }
	return statusCode === 401 || status === "UNAUTHORIZED"
}

/**
 * The request's session without renewing it. A session Better Auth refuses
 * while projecting the workspace (suspended or locked account, missing user)
 * is a 401, not an unexpected 500, so clients treat it as revocation (FND-3).
 */
async function readSession(headers: Record<string, string | string[] | undefined> | undefined) {
	try {
		return await getAuth().api.getSession({
			headers: fromNodeHeaders(headers ?? {}),
			query: { disableRefresh: true },
		})
	} catch (error) {
		if (isUnauthorizedAuthError(error)) throw new UnauthorizedException("Your session has expired")
		throw error
	}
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
	if (path === "/onboarding/review" || path === "/onboarding/branch-requests")
		return method === "GET"
	const segments = path.split("/")
	if (path.startsWith("/onboarding/branch-requests/")) {
		const [, , , requestId, action, documentId] = segments
		return (
			APPLICANT_DOCUMENT_ID.test(requestId ?? "") &&
			((method === "POST" && action === "decision" && segments.length === 5) ||
				(method === "GET" &&
					action === "documents" &&
					segments.length === 6 &&
					APPLICANT_DOCUMENT_ID.test(documentId ?? "")))
		)
	}
	const [, module, route, userId, action, documentId] = segments
	if (module !== "onboarding" || !ApplicantUserIdSchema.safeParse(userId).success) return false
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
			request.session === undefined ? await readSession(request.headers) : request.session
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
			const isSystemDataRead =
				request.method === "GET" &&
				(pathname ?? "").startsWith("/system-admin/") &&
				canViewSystemData(homeActor.id)
			if (
				hasWorkspaceBinding ||
				request.headers?.["x-workspace-branch-id"] !== undefined ||
				(!isOnboardingReview && !isSystemDataRead && !isOwnProfile && !isPasswordChange)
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
			// RON-367: opt-in, like the refusals below. No page opens a review, so
			// the row lists none; it is filed under the account's own company.
			const reviewAudit = this.reflector.getAllAndOverride<PageDenialAudit>(AUDIT_PAGE_DENIAL, [
				context.getHandler(),
				context.getClass(),
			])
			if (reviewAudit)
				await recordPageDenial(
					homeActor,
					{ routes: [] },
					request,
					reviewAudit,
					"administrator_required"
				)
			throw new ForbiddenException("Onboarding administrator access is required.")
		}
		const isOwnProfileRead =
			request.method === "GET" && (pathname === ownPath || pathname === `${ownPath}/esign`)
		const isOwnSignatureUpload =
			request.method === "POST" &&
			(pathname === "/upload/single" || pathname === "/upload/multiple") &&
			request.query?.folder === "signatures"
		// ACC-5B: closing one's own login is not company accounting work.
		const isOwnAccountDeletion =
			request.method === "POST" && pathname === "/account-deletion-requests"
		const isOwnAccountChange =
			isPasswordChange ||
			isOwnAccountDeletion ||
			(request.method === "PATCH" && pathname === ownPath) ||
			(request.method === "POST" && pathname === `${ownPath}/esign`) ||
			isOwnSignatureUpload
		const isNoticeAcknowledgement =
			hasWorkspaceBinding &&
			request.method === "POST" &&
			/^\/service-notices\/[1-9]\d{0,18}\/acknowledge$/.test(pathname ?? "")
		// The search reads the Audit Trail. POST keeps buyer identity out of the URL.
		const isAuditTrailSearch =
			hasWorkspaceBinding &&
			request.method === "POST" &&
			pathname === "/accounting-audit-entries/search"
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
		const declaredPages = this.reflector.getAllAndOverride<PageAccessRequirement>(
			REQUIRED_PAGE_ACCESS,
			[context.getHandler(), context.getClass()]
		)
		// SET-9: a profile-only edit of the user's own account is not user administration.
		const isOwnUserPatch = request.method === "PATCH" && pathname === ownPath
		const isOwnProfileEdit = isOwnUserPatch && isSelfProfileChange(request.body)
		const isUserAdministration = Boolean(
			declaredPages && "userAdministration" in declaredPages && !isOwnProfileEdit
		)
		// An OCR scan needs an invoice entry page only for a sales invoice (INV-12).
		const requiredPages =
			declaredPages &&
			("userAdministration" in declaredPages
				? isUserAdministration
				: requirementApplies(declaredPages, request))
				? declaredPages
				: undefined
		// Opt-in (DSH-1, WSP-3): a marked endpoint's refusals are audited.
		const audit = this.reflector.getAllAndOverride<PageDenialAudit>(AUDIT_PAGE_DENIAL, [
			context.getHandler(),
			context.getClass(),
		])
		const auditRefusal = async (reason: PageDenialReason) => {
			if (audit && requiredPages)
				await recordPageDenial(actor, requiredPages, request, audit, reason)
		}
		if (
			actor.workspaceRole === "viewer" &&
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			// SET-9: a viewer's own-account exemption covers profile fields only.
			(!isOwnAccountChange || (isOwnUserPatch && !isOwnProfileEdit)) &&
			!isNoticeAcknowledgement &&
			!isAuditTrailSearch &&
			!isWorkspaceManagement
		) {
			await auditRefusal("read_only_workspace")
			throw new ForbiddenException("This client workspace is read-only")
		}
		if (
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!actor.isAdmin &&
			!canWriteCompanyAccounting(actor) &&
			!isPlatformAdministrator(actor.id) &&
			!isOwnAccountChange &&
			!isNoticeAcknowledgement &&
			!isAuditTrailSearch &&
			!isWorkspaceManagement
		) {
			await auditRefusal("read_only_company_access")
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
			await auditRefusal("administrator_required")
			throw new ForbiddenException("Company administrator access is required for user management")
		}
		if (requiredPages) {
			try {
				await assertActionPageAccess(actor, requiredPages, request)
			} catch (error) {
				if (error instanceof ForbiddenException) await auditRefusal("page_grant")
				throw error
			}
		}
		// SET-9: a page grant alone is not enough to administer staff accounts.
		if (isUserAdministration && !actor.isAdmin && !isPlatformAdministrator(actor.id)) {
			await auditRefusal("administrator_required")
			throw new ForbiddenException("Company administrator access is required for user management")
		}
		request.session = { ...session, user: { ...session.user, ...actor } }
		request.user = request.session.user
		request.currentActor = actor
		bindWorkspaceActor(actor, homeActor, activeSession.id)
		return true
	}
}
