---
name: tanstack-query-orpc
description: TanStack Query + typed oRPC client patterns for accounting's apps/web — orpc.<router>.<procedure>.queryOptions(), mutationOptions(), key() invalidation, the workspace-scoped QueryClient and mutation toasts. Use when creating query hooks, mutations, invalidating cache, or working under services/orpc/ or services/tanstack-query/. Triggers on data fetching, cache invalidation, optimistic updates, workspace switching or query-key design.
frameworks:
  - tanstack-query
  - orpc
  - nextjs
languages:
  - typescript
  - tsx
category: data-fetching
updated: 2026-12-07
---

# TanStack Query + oRPC Data-Fetching Skill (accounting)

> Accounting: rewritten for `apps/web` (AGT-2). The template's "raw `apiFetch()`, no oRPC client" rule, its `PersistQueryClientProvider` IndexedDB cache, persisted offline mutation defaults and paused-mutation replay are **not** used here (PRD D7, P12). Accounting uses a typed oRPC client and its own offline worker.

## Quick Reference

**When to Use**: Creating query/mutation hooks, invalidating cache, or touching `services/orpc/` and `services/tanstack-query/`.

**Cardinal rule**: data goes through the typed oRPC client `orpc` from `@/services/orpc/client`, with TanStack Query: `orpc.<router>.<procedure>.queryOptions()` / `.mutationOptions()`, and `.key()` for invalidation. The web app never imports `@repo/db`.

**Versions**: `@tanstack/react-query` 5.104 (`catalog:`), `@orpc/client`, `@orpc/openapi-client`, `@orpc/tanstack-query` 1.16, React 19.2.

## Architecture

```
apps/web/services/
  ├── orpc/
  │   ├── client.ts           # OpenAPILink(v1Contract) -> createORPCClient -> createTanstackQueryUtils(path: ["orpc"])
  │   ├── orpc-server.ts      # server-only: sets globalThis.$orpc with cookie + x-workspace-* forwarding
  │   ├── contract-types.ts   # V1Inputs / V1Outputs, ArrayItem, SerializeDates
  │   └── error-decoder.ts    # decodeNestApiError: Nest { success:false, error } and oRPC errors -> ORPCError
  └── tanstack-query/
      ├── query-client.ts     # createQueryClient(workspaceScope?), getQueryClient()
      ├── provider.tsx        # QueryProvider (plain QueryClientProvider), HydrateClient
      └── mutation-toast.ts   # MutationCache toasts, driven by mutation meta.toast

apps/web/features/[feature]/api/[feature].hooks.ts   # "use client" hooks over orpc
```

## The oRPC client

```typescript
// services/orpc/client.ts (abridged)
export function createOrpcLink(options?: OrpcLinkOptions) {
	return new OpenAPILink(v1Contract, {
		url: getApiBaseUrl(),                         // same-origin /api/v1 proxy in the browser
		customErrorResponseBodyDecoder: decodeNestApiError,
		fetch: async (url, init) => {
			// server side only: forwards cookie + x-workspace-* headers from orpc-server.ts
			return fetch(url, { ...init, headers, credentials: "include", cache: "no-store" })
		},
	})
}

const baseOrpc: OrpcClient = globalThis.$orpc ?? createORPCClient<OrpcClient>(link)
export const orpc = createTanstackQueryUtils(baseOrpc, { path: ["orpc"] })
```

- Keys live under the `["orpc"]` base path, so they never collide with non-oRPC keys such as `sessionKeys.all = ["session"]` (`features/auth/api/session.hooks.ts`).
- In the browser, the `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` headers are attached by `features/client-workspaces/lib/workspace-session.ts` and `features/branch-workspaces/lib/branch-workspace-session.ts`. Never set them by hand in a feature. They bind a request to its context; they never grant access (P02).

## Query hooks

```typescript
// features/users/api/users.hooks.ts
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type SecurityEventsFilter = V1Inputs["securityEvents"]["list"]

export function useUserQuery(id: string) {
	return useQuery(orpc.users.get.queryOptions({ input: { id }, enabled: !!id, staleTime: 60 * 1000 }))
}

export function useSecurityEventsQuery(filters: SecurityEventsFilter) {
	return useQuery(orpc.securityEvents.list.queryOptions({ input: filters, staleTime: 30 * 1000 }))
}
```

- One hook file per feature, `"use client"`, in `features/[feature]/api/`.
- Derive input and output types from `V1Inputs` / `V1Outputs`; never hand-write request or response interfaces.
- Money fields arrive as decimal strings. Keep them strings; use `@repo/contracts/invoice-calculation` for any total (P05).

## Mutations and invalidation

```typescript
export function useUpdateUserMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.users.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.users.key() })
			},
		})
	)
}
```

- Invalidate with `orpc.<router>.key()` (whole router) or `orpc.<router>.<procedure>.key()`.
- A workspace switch can finish while a mutation is in flight. Before writing its result into the cache with `setQueryData`, check it still belongs to the current company/branch (see `useCreateUserMutation`).
- Disable the submit control while a financial mutation is pending, and on a lost response keep the entered values, refresh and reconcile before retrying (P08). A retry of the same intent reuses the same request UUID and payload (P09); the backend's `IdempotencyInterceptor` handles replay.
- Official invoice numbers come from the server. Never increment a "next number" on the client (P07).

### Mutation toasts

`createQueryClient` installs a `MutationCache` that calls `notifyMutationPending/Success/Error` (`mutation-toast.ts`). Control the text per mutation with `meta: { toast: { silent?, loading?, success?, error? } }`. Error text comes from `getApiErrorMessage` (`core/lib/api-error.ts`), which never renders a raw response body.

## Errors

- `decodeNestApiError` turns accounting's `{ success: false, error: { code, message, details? } }` body and oRPC error JSON into an `ORPCError` with `status`, `code` and a readable message.
- Classify errors by `status` or oRPC `code`, never by message text. A timeout or 5xx while resolving the session or workspace is retryable, not a sign-out or denial (P01).
- Loading, empty, denied, failed, offline and unconfirmed are distinct UI states (P11).

## QueryClient configuration

```typescript
// services/tanstack-query/query-client.ts (abridged)
export const createQueryClient = (workspaceScope?: string) =>
	new QueryClient({
		mutationCache: new MutationCache({ onMutate, onSuccess, onError }), // toasts
		defaultOptions: {
			queries: {
				networkMode: "offlineFirst",
				queryKeyHashFn(queryKey) {
					const [json, meta] = serializer.serialize(
						workspaceScope ? ["branch-workspace", workspaceScope, ...queryKey] : queryKey
					)
					return JSON.stringify({ json, meta })
				},
				staleTime: 60 * 1000,
			},
			mutations: { networkMode: "always" },
			dehydrate: { shouldDehydrateQuery, serializeData },
			hydrate: { deserializeData },
		},
	})
```

- `getQueryClient()` is per-request on the server (`cache(createQueryClient)`) and a singleton in the browser.
- `BranchWorkspacesProvider` (`features/branch-workspaces/components/branch-workspaces-provider.tsx`) creates a client per branch workspace with `createQueryClient(scopeKey)`, so every query hash is scoped by the branch workspace. On a switch it suspends offline sync, then `cancelQueries()` and `clear()` (P03). Don't bypass this with a global cache or a module-level client.
- Mutations use `networkMode: "always"`: they are not paused and queued offline. Only prepared draft invoices work offline, through `features/offline/` and the service worker (P12). Don't add `PersistQueryClientProvider`, `setMutationDefaults` replay or a persisted mutation queue.

## SSR prefetch / hydrate

`HydrateClient` (`services/tanstack-query/provider.tsx`) wraps children in `HydrationBoundary` with `dehydrate(client)`. Prefetch in a server component with the same `orpc.*.queryOptions(...)` (the server `$orpc` client forwards the cookie and workspace headers), then render the client component inside `HydrateClient`.

## Testing

Web unit tests are Vitest (`pnpm --filter @repo/web test`, files `*.test.ts(x)`, jsdom). Mock the `orpc` module or the fetch boundary; tests never reach a real backend or database.

## Key Rules

1. Use `orpc.<router>.<procedure>.queryOptions()` / `.mutationOptions()` and `.key()`; don't hand-roll `fetch` calls for contract endpoints.
2. One hook file per feature: `features/[feature]/api/[feature].hooks.ts`, `"use client"`.
3. Types from `V1Inputs` / `V1Outputs`.
4. Classify errors by status or code, not message text.
5. Keep the workspace-scoped `queryKeyHashFn` and clear caches on a workspace switch (P03).
6. No persisted query cache and no offline mutation queue (PRD D7, P12).
