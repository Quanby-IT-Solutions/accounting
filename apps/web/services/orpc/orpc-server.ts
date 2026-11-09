import "server-only"

import { headers } from "next/headers"
import { createORPCClient } from "@orpc/client"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import { getSession } from "@/services/better-auth/auth-server"

import { createOrpcLink, type OrpcClient } from "./client"

const link = createOrpcLink({
	getCookieHeader,
	getWorkspaceHeaders: async (): Promise<Record<string, string>> => {
		const incoming = await headers()
		const companyId = incoming.get("x-workspace-company-id")
		const userId = incoming.get("x-workspace-user-id")
		if (companyId || userId)
			return { "x-workspace-company-id": companyId ?? "", "x-workspace-user-id": userId ?? "" }
		const session = await getSession()
		const user = session?.user as { id?: string; companyId?: string | null } | undefined
		return user?.id && user.companyId
			? { "x-workspace-company-id": user.companyId, "x-workspace-user-id": user.id }
			: {}
	},
})

const globalClient = globalThis as typeof globalThis & {
	$orpc?: OrpcClient
}

globalClient.$orpc = createORPCClient<OrpcClient>(link)
