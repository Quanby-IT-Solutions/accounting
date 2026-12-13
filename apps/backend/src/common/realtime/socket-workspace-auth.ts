import type { Socket } from "socket.io"

import { getAuth } from "@repo/auth"
import { getOnboardingAdminAccess } from "@repo/auth/onboarding-admin"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { requireHomeActor } from "@/common/security/actor-policy"
import { env } from "@/config/env.config"

export const socketAllowedOrigins = env.CORS_ORIGINS.split(",").map(origin => origin.trim())

/** Browser claims never select a socket's user or active company workspace. */
export async function authenticateSocketWorkspace(client: Pick<Socket, "handshake">) {
	const origin = client.handshake.headers.origin
	if (origin && !socketAllowedOrigins.includes(origin)) throw new Error("Origin denied")
	const headers = new Headers()
	for (const [key, value] of Object.entries(client.handshake.headers)) {
		if (typeof value === "string") headers.set(key, value)
		else if (Array.isArray(value)) headers.set(key, value.join(", "))
	}
	const session = await getAuth().api.getSession({
		headers,
		query: { disableCookieCache: true, disableRefresh: true },
	})
	if (!session?.user?.id || !session.session?.id) throw new Error("Session required")
	const home = await requireHomeActor(session.user.id)
	if (home.onboardingRequired || getOnboardingAdminAccess(home.id).isOnboardingAdmin)
		throw new Error("Workspace access denied")
	const access = await resolveWorkspaceAccess(createDBClient(), {
		userId: home.id,
		sessionId: session.session.id,
		homeCompanyId: home.companyId,
		homeRole: home.role,
		homeIsAdmin: home.isAdmin,
	})
	if (!access.companyId) throw new Error("Company assignment required")
	return {
		actor: {
			...home,
			...access,
			branchId: access.isClientWorkspace ? null : home.branchId,
			companyId: access.companyId,
		},
		sessionId: session.session.id,
	}
}
