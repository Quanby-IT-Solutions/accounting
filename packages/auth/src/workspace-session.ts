import { APIError, createAuthEndpoint, getSession } from "better-auth/api"
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies"
import { customSession } from "better-auth/plugins"

import type { DBClient } from "@repo/db/client"
import {
	resolveCompanyWorkspaceAccess,
	resolveWorkspaceAccess,
	WorkspaceAccessError,
} from "@repo/db/workspace-access"

type SessionPayload = {
	user: { id: string; companyId?: unknown; role?: unknown; isAdmin?: unknown }
	session: { id: string }
}

export async function projectWorkspaceSession<T extends SessionPayload>(
	db: Pick<DBClient, "execute">,
	payload: T
) {
	const homeCompanyId = typeof payload.user.companyId === "string" ? payload.user.companyId : null
	const homeRole = payload.user.role
	if (homeRole !== "super_administrator" && homeRole !== "accountant") {
		throw new APIError("UNAUTHORIZED", {
			code: "SESSION_UNAVAILABLE",
			message: "Your session is unavailable.",
		})
	}
	const platformAdmin = (process.env.PLATFORM_ADMIN_USER_IDS ?? "")
		.split(",")
		.map(id => id.trim())
		.includes(payload.user.id)
	try {
		const input: Parameters<typeof resolveWorkspaceAccess>[1] = {
			userId: payload.user.id,
			sessionId: payload.session.id,
			homeCompanyId,
			homeRole,
			homeIsAdmin: payload.user.isAdmin === true,
		}
		// Ordinary client sessions are fixed to the user's stored company. Old
		// active-company selections and managed memberships cannot project authority.
		const workspace = platformAdmin
			? await resolveWorkspaceAccess(db, input)
			: await resolveCompanyWorkspaceAccess(db, { ...input, companyId: homeCompanyId })
		return {
			...payload,
			user: {
				...payload.user,
				...workspace,
				isPlatformAdmin: platformAdmin,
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
		// Keep the authenticated identity available for a verified switch home.
		// No accounting data may use this state as a home-company fallback.
		return {
			...payload,
			user: {
				...payload.user,
				isPlatformAdmin: platformAdmin,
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
