import { APIError, createAuthEndpoint, getSession } from "better-auth/api"
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies"
import { customSession } from "better-auth/plugins"

import { APPLICANT_ONBOARDING_PATH } from "@repo/contracts/applicant-onboarding"
import type { DBClient } from "@repo/db/client"
import { resolveWorkspaceAccess, WorkspaceAccessError } from "@repo/db/workspace-access"

import { getOnboardingAdminAccess } from "./onboarding-admin.js"

type SessionPayload = {
	user: {
		id: string
		companyId?: unknown
		role?: unknown
		isAdmin?: unknown
		emailVerified?: unknown
		restrictedRedirectPath?: unknown
	}
	session: { id: string }
}

export { APPLICANT_ONBOARDING_PATH }

export async function projectWorkspaceSession<T extends SessionPayload>(
	db: Pick<DBClient, "execute">,
	payload: T
) {
	const { restrictedRedirectPath, ...visibleUser } = payload.user
	const onboardingRequired = restrictedRedirectPath === APPLICANT_ONBOARDING_PATH
	if (onboardingRequired && payload.user.emailVerified !== true)
		throw new APIError("UNAUTHORIZED", {
			code: "EMAIL_NOT_VERIFIED",
			message: "Verify your email address before signing in.",
		})
	const homeCompanyId = typeof payload.user.companyId === "string" ? payload.user.companyId : null
	const homeRole = payload.user.role
	if (homeRole !== "super_administrator" && homeRole !== "accountant") {
		throw new APIError("UNAUTHORIZED", {
			code: "SESSION_UNAVAILABLE",
			message: "Your session is unavailable.",
		})
	}
	const administration = getOnboardingAdminAccess(payload.user.id, onboardingRequired)
	const dedicatedReviewerSession = () => ({
		...payload,
		session: { ...payload.session, activeCompanyId: null },
		user: {
			...visibleUser,
			...administration,
			onboardingRequired,
			companyId: null,
			homeCompanyId: null,
			role: "accountant" as const,
			isAdmin: false,
			isBusinessOwner: undefined,
			isFirmAdmin: false,
			isClientWorkspace: false,
			workspaceRole: null,
			isReadOnlyWorkspace: true,
			workspaceAccessUnavailable: false,
			branchId: null,
			branch: null,
			officeId: null,
			terminalId: null,
		},
	})
	try {
		const input: Parameters<typeof resolveWorkspaceAccess>[1] = {
			userId: payload.user.id,
			sessionId: payload.session.id,
			homeCompanyId,
			homeRole,
			homeIsAdmin: payload.user.isAdmin === true,
		}
		const workspace = await resolveWorkspaceAccess(db, input)
		if (administration.isOnboardingAdmin) return dedicatedReviewerSession()
		return {
			...payload,
			user: {
				...visibleUser,
				...workspace,
				...administration,
				onboardingRequired,
				workspaceAccessUnavailable: false,
				...(workspace.isClientWorkspace
					? { branchId: null, branch: null, officeId: null, terminalId: null }
					: {}),
			},
		}
	} catch (error) {
		if (!(error instanceof WorkspaceAccessError)) throw error
		if (error.code === "SESSION_UNAVAILABLE")
			throw new APIError("UNAUTHORIZED", { code: error.code, message: error.message })
		if (administration.isOnboardingAdmin) return dedicatedReviewerSession()
		// Keep the authenticated identity available for a verified switch home.
		// No accounting data may use this state as a home-company fallback.
		return {
			...payload,
			user: {
				...visibleUser,
				...administration,
				onboardingRequired,
				isFirmAdmin: error.isFirmAdmin,
				companyId: null,
				homeCompanyId,
				role: homeRole,
				isAdmin: false,
				isClientWorkspace: true,
				workspaceRole: null,
				isReadOnlyWorkspace: true,
				workspaceAccessUnavailable: true,
				branchId: null,
				branch: null,
				officeId: null,
				terminalId: null,
			},
		}
	}
}

/** Preserve the repository's POST-only idle renewal while projecting both reads. */
export function workspaceSessionPlugin(db: Pick<DBClient, "execute">) {
	const project = (payload: SessionPayload) => projectWorkspaceSession(db, payload)
	const plugin = customSession(project)
	const base = getSession()
	return {
		...plugin,
		endpoints: {
			getSession: createAuthEndpoint(
				"/get-session",
				{
					...base.options,
					metadata: { ...base.options.metadata, CUSTOM_SESSION: true },
				},
				async ctx => {
					const { headers, response } = await base({
						...ctx,
						asResponse: false,
						returnHeaders: true,
					})
					const projected = response ? await project(response) : null
					for (const cookie of headers.getSetCookie()) {
						for (const [name, attributes] of parseSetCookieHeader(cookie)) {
							ctx.setCookie(name, attributes.value, toCookieOptions(attributes))
						}
					}
					headers.delete("set-cookie")
					headers.forEach((value, name) => ctx.setHeader(name, value))
					return ctx.json(projected)
				}
			),
		},
	}
}
