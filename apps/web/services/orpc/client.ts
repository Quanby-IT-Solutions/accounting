import { createORPCClient } from "@orpc/client"
import type { ContractRouterClient } from "@orpc/contract"
import type { JsonifiedClient } from "@orpc/openapi-client"
import { OpenAPILink } from "@orpc/openapi-client/fetch"
import { createTanstackQueryUtils } from "@orpc/tanstack-query"

import { v1Contract, type V1Contract } from "@repo/contracts"

import { getApiBaseUrl } from "@/core/lib/utils"

import { decodeNestApiError } from "./error-decoder"

type OrpcRequestContext = { idempotencyKey?: string }
export type OrpcClient = JsonifiedClient<ContractRouterClient<V1Contract, OrpcRequestContext>>

declare global {
	var $orpc: OrpcClient | undefined
}

interface OrpcLinkOptions {
	getCookieHeader?: () => Promise<string>
	getWorkspaceHeaders?: () => Promise<Record<string, string>>
}

/** OBS-2 flag. A literal process.env read, so Next.js inlines it; test sandboxes may have no process. */
function showErrorReference(): boolean {
	try {
		// eslint-disable-next-line no-restricted-properties -- OBS-2 flag; a literal read so Next.js inlines it (see above)
		return process.env.NEXT_PUBLIC_SHOW_ERROR_REFERENCE === "true"
	} catch {
		return false
	}
}

export function createOrpcLink(options?: OrpcLinkOptions) {
	return new OpenAPILink<OrpcRequestContext>(v1Contract, {
		url: getApiBaseUrl(),
		headers: ({ context }) => {
			const headers = new Headers()
			if (context.idempotencyKey) headers.set("Idempotency-Key", context.idempotencyKey)
			return headers
		},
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

			const response = await fetch(url, {
				...init,
				headers,
				credentials: "include",
				cache: "no-store",
			})
			// OBS-2: with NEXT_PUBLIC_SHOW_ERROR_REFERENCE=true, remember a 5xx's request ID for the
			// error toast. Unset (default): nothing is recorded and the response is returned as is.
			if (response.status >= 500 && showErrorReference()) {
				const id = response.headers.get("x-request-id")
				if (id)
					(
						globalThis as { __quanbyErrorReference?: { id: string; at: number } }
					).__quanbyErrorReference = { id, at: Date.now() }
			}
			return response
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
