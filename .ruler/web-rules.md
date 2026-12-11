---
description: Next.js frontend conventions for apps/web
globs: ["apps/web/**/*.ts", "apps/web/**/*.tsx"]
alwaysApply: false
---

# Next.js Frontend Rules (`apps/web/`)

`apps/web/AGENTS.md` is written by `next dev`. Read it (it points at the Next.js 16 docs in `node_modules/next/dist/docs/`) but never edit or commit changes to it.

## Directory Organization

```
apps/web/
├── app/                      # Next.js routes
│   ├── (site)/(auth)/        # login, register, reset-password, session, force-password-change
│   ├── (site)/(public)/      # landing, buyer-invoice/[token]
│   ├── (site)/(workspace)/   # account, dashboard, accounting/* pages
│   ├── api/v1/[...path]/     # same-origin API proxy to the backend
│   ├── api/_lib/             # proxy helpers
│   └── offline-worker.js/    # service worker route (never modified)
├── features/                 # Business logic by feature
│   └── [feature-name]/
│       ├── api/              # TanStack Query hooks over the oRPC client
│       ├── components/       # Feature-specific UI
│       └── lib/              # Feature utilities and state
├── core/                     # components (ui/ = shadcn), context, hooks, lib, styles
├── services/
│   ├── better-auth/          # auth-client.ts, auth-server.ts
│   ├── orpc/                 # client.ts (orpc + TanStack utils), orpc-server.ts, contract-types.ts
│   ├── realtime/             # socket client, workspace events, use-realtime-refresh
│   └── tanstack-query/       # query-client.ts, provider.tsx, mutation-toast.ts
├── middleware.ts
└── env.ts                    # @t3-oss/env-nextjs validation
```

## Business Logic Placement

- Put **new** business logic in `features/[feature-name]/`. Keep `page.tsx` files thin when you create them.

> Accounting: several existing pages hold their logic in `app/` (for example `accounting/sales-invoice/page.tsx`). Do not move it as a side effect of another change (PRD zero-impact rule 5, no forced churn). Extract only when the ticket asks.

> Accounting: there are no `features/*/server/` folders and no server actions. The web app never imports `@repo/db`. All data goes through the backend API.

## File Naming Conventions

- **Components / files / folders**: kebab-case (`credit-memo-workspace.tsx`, `branch-workspaces/`)
- **Hooks**: `use-[name].ts`; feature API hooks are `[feature].hooks.ts` or `use-[feature].ts` in `api/`

## Data Fetching: oRPC client + TanStack Query

> Accounting: the web app **does** use a typed oRPC client (`services/orpc/client.ts`). The template's "no oRPC client, use raw `apiFetch()`" rule does not apply here.

`features/users/api/users.hooks.ts`

```typescript
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

export function useUserQuery(id: string) {
	return useQuery(orpc.users.get.queryOptions({ input: { id }, enabled: !!id }))
}
```

- Use `orpc.<router>.<procedure>.queryOptions()` / `.mutationOptions()` and invalidate with `.key()`. Keys live under the `["orpc"]` base path.
- Derive input and output types from `V1Inputs` / `V1Outputs` (`services/orpc/contract-types.ts`).
- Server components use `services/orpc/orpc-server.ts`, which forwards the cookie and workspace headers.
- Classify errors by status or oRPC code (`core/lib/api-error.ts`, `services/orpc/error-decoder.ts`), never by message text.
- Requests go through the same-origin proxy `app/api/v1/[...path]/route.ts`. Its forwarded-header list is checked by `scripts/__tests__/web-api-proxy.test.mjs`; change it only when the ticket says so.

### Workspace (P02, P03, P04)

- The `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` headers are attached by `features/client-workspaces/lib/workspace-session.ts` and `features/branch-workspaces/lib/branch-workspace-session.ts`. Do not set them by hand in a feature.
- The query client scopes every query key by the branch workspace (`queryKeyHashFn` in `services/tanstack-query/query-client.ts`). Do not bypass it with a global cache.
- On a workspace switch, cached records, PDFs and drafts from the old workspace must not be shown (P03). "All branches" is reporting only; hide or disable issuance there (P04).

### Offline (P12)

- Offline support is accounting's own: `features/offline/` and the service worker route. Only prepared draft invoices work offline.
- Do not add `PersistQueryClientProvider`, offline mutation defaults or a persisted mutation queue.

> Accounting: the template's offline-first persisted TanStack cache and mutation defaults are not ported (PRD D7).

### States (P08, P11)

- Loading, empty, denied, failed, offline and unconfirmed are distinct states. Disable financial mutations while authority is pending or failed. Disable duplicate submission.

## Money, dates and numbers in the UI

- Render money from decimal strings; never compute authoritative totals with `number` (P05).
- Display business dates in Asia/Manila (P06).
- Show the next invoice number as informational only (P07).

## Access in the UI

- Visible pages come from the user's page grants (`core/lib/route-access.ts`, `core/lib/user-route-access.ts`, `@repo/contracts` `app-routes.ts`). Hiding a button is not authorisation; the backend rechecks (D6).
- Never gate UI on a displayed role name.

## Component Structure

- Use shadcn/ui components in `core/components/ui/` as the base library.
- Feature-specific components go in `features/[feature-name]/components/`. Shared components go in `core/components/`.
- No UI changes (copy, error pages, layout) in template ports without product sign-off (PRD non-goals, D20, D21).

## Authentication

Better Auth client in `services/better-auth/auth-client.ts`. The base URL is the **same-origin proxy** (`${window.location.origin}/api/v1/auth`), so cookies are written for the web domain. The two-factor client plugin is enabled.

Server-side session reads use `services/better-auth/auth-server.ts` with `getAuthUrl()` (`services/better-auth/lib/utils.ts`).

> Accounting: the browser client uses the same-origin proxy, not `getAuthUrl()`. Do not port the template's auth screens or session handling (PRD D21).

## Environment Variables

- Define in `env.ts` with `@t3-oss/env-nextjs`. Prefix client-side variables with `NEXT_PUBLIC_`.
- Update `apps/web/.env.example` and `docs/DOMAIN-MODEL.md` when adding variables. New keys default to today's behaviour.
