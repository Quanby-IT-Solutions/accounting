import { createORPCClient } from "@orpc/client"
import type { ContractRouterClient } from "@orpc/contract"
import type { JsonifiedClient } from "@orpc/openapi-client"
import { OpenAPILink } from "@orpc/openapi-client/fetch"
import { createTanstackQueryUtils } from "@orpc/tanstack-query"

import { v1Contract, type V1Contract } from "@repo/contracts"

import { getApiBaseUrl } from "@/core/lib/utils"

import { decodeNestApiError } from "./error-decoder"

export type OrpcClient = JsonifiedClient<ContractRouterClient<V1Contract>>

declare global {
	var $orpc: OrpcClient | undefined
}

interface OrpcLinkOptions {
	getCookieHeader?: () => Promise<string>
	getWorkspaceHeaders?: () => Promise<Record<string, string>>
}

export function createOrpcLink(options?: OrpcLinkOptions) {
	return new OpenAPILink(v1Contract, {
		url: getApiBaseUrl(),
		customErrorResponseBodyDecoder: decodeNestApiError,
		fetch: async (url, init) => {
			const isServer = typeof window === "undefined"
			const initHeaders = init && "headers" in init ? (init as RequestInit).headers : undefined
			const headers = new Headers(initHeaders)
			headers.set("Content-Type", "application/json")

			if (isServer && options?.getCookieHeader) {
				const cookieHeader = await options.getCookieHeader()
				if (cookieHeader) {
					headers.set("cookie", cookieHeader)
				}
			}
			if (isServer && options?.getWorkspaceHeaders) {
				for (const [key, value] of Object.entries(await options.getWorkspaceHeaders()))
					headers.set(key, value)
			}

			return fetch(url, {
				...init,
				headers,
				credentials: "include",
				cache: "no-store",
			})
		},
	})
}

const link = createOrpcLink()

/**
 * Base oRPC client for direct API calls.
 * Uses OpenAPI Link to communicate with the NestJS backend via HTTP.
 */
const baseOrpc: OrpcClient = globalThis.$orpc ?? createORPCClient<OrpcClient>(link)

/**
 * Type-safe oRPC client with TanStack Query utilities.
 * Use .queryOptions() / .mutationOptions() with useQuery/useMutation, and .key() for invalidation.
 * Base path ["orpc"] avoids key collisions with non-oRPC queries (e.g. session).
 */
export const orpc = createTanstackQueryUtils(baseOrpc, {
	path: ["orpc"],
})
