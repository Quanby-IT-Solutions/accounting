import { cache } from "react"
import { StandardRPCJsonSerializer } from "@orpc/client/standard"
import {
	defaultShouldDehydrateQuery,
	isServer,
	MutationCache,
	QueryClient,
} from "@tanstack/react-query"

import { notifyMutationError, notifyMutationPending, notifyMutationSuccess } from "./mutation-toast"

const serializer = new StandardRPCJsonSerializer({ customJsonSerializers: [] })

/**
 * Creates a QueryClient with oRPC-compatible key hashing and dehydration/hydration.
 * Safe for both oRPC and non-oRPC queries (e.g. session).
 */
export const createQueryClient = (workspaceScope?: string) =>
	new QueryClient({
		mutationCache: new MutationCache({
			onMutate: (_variables, mutation) => {
				notifyMutationPending(mutation)
			},
			onSuccess: (_data, _variables, _context, mutation) => {
				notifyMutationSuccess(mutation)
			},
			onError: (error, _variables, _context, mutation) => {
				notifyMutationError(mutation, error)
			},
		}),
		defaultOptions: {
			queries: {
				networkMode: "offlineFirst",
				queryKeyHashFn(queryKey) {
					const [json, meta] = serializer.serialize(
						workspaceScope ? ["branch-workspace", workspaceScope, ...queryKey] : queryKey
					)
					return JSON.stringify({ json, meta })
				},
				// With SSR, we usually want to set some default staleTime
				// above 0 to avoid refetching immediately on the client
				staleTime: 60 * 1000,
			},
			mutations: {
				networkMode: "always",
			},
			dehydrate: {
				shouldDehydrateQuery: query =>
					defaultShouldDehydrateQuery(query) || query.state.status === "pending",
				serializeData(data) {
					const [json, meta] = serializer.serialize(data)
					return { json, meta }
				},
			},
			hydrate: {
				deserializeData(data: { json: unknown; meta: unknown }) {
					return serializer.deserialize(
						data.json,
						data.meta as Parameters<typeof serializer.deserialize>[1]
					)
				},
			},
		},
	})

const getServerQueryClient = cache(createQueryClient)

let clientQueryClientSingleton: QueryClient | undefined = undefined

/**
 * Returns a QueryClient: per-request cached on server, singleton on client.
 */
export const getQueryClient = () => {
	if (isServer) return getServerQueryClient()
	clientQueryClientSingleton ??= createQueryClient()
	return clientQueryClientSingleton
}
