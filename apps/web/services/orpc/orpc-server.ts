import "server-only"

import { headers } from "next/headers"
import { createORPCClient } from "@orpc/client"

import { getClientAddressHeaders, getCookieHeader } from "@/core/lib/cookie-utils"
import { getSession } from "@/services/better-auth/auth-server"

import { createOrpcLink, type OrpcClient } from "./client"

/** The workspace headers, exactly as before AUTH-2. */
async function workspaceHeaders(): Promise<Record<string, string>> {
	const incoming = await headers()
	const companyId = incoming.get("x-workspace-company-id")
	const userId = incoming.get("x-workspace-user-id")
	const branchId = incoming.get("x-workspace-branch-id")
	const branch: Record<string, string> =
		branchId === null ? {} : { "x-workspace-branch-id": branchId }
	if (companyId || userId)
		return {
			"x-workspace-company-id": companyId ?? "",
			"x-workspace-user-id": userId ?? "",
			...branch,
		}
	const session = await getSession()
	const user = session?.user as { id?: string; companyId?: string | null } | undefined
	return user?.id && user.companyId
		? { "x-workspace-company-id": user.companyId, "x-workspace-user-id": user.id, ...branch }
		: {}
}

const link = createOrpcLink({
	getCookieHeader,
	getWorkspaceHeaders: async (): Promise<Record<string, string>> => {
		// AUTH-2: off by default; then the returned headers are exactly as before.
		const clientAddress =
			// eslint-disable-next-line no-restricted-properties -- AUTH-2 opt-in flag, read raw so env.ts validation is not added here (default unchanged)
			process.env.FORWARD_CLIENT_ADDRESS === "true" ? await getClientAddressHeaders() : {}
		return { ...(await workspaceHeaders()), ...clientAddress }
	},
})

const globalClient = globalThis as typeof globalThis & {
	$orpc?: OrpcClient
}

globalClient.$orpc = createORPCClient<OrpcClient>(link)
