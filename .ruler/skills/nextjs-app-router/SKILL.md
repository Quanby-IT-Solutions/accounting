---
name: nextjs-app-router
description: Next.js 16 App Router conventions for accounting's apps/web. Use when creating pages, layouts, route handlers, server components, client components, or working in apps/web/. Triggers on tasks involving routing, SSR, RSC, metadata, the same-origin API proxy, workspace layouts, or Next.js configuration.
frameworks:
  - nextjs
languages:
  - typescript
  - tsx
category: frontend
updated: 2026-12-07
---

# Next.js 16 App Router Skill (accounting)

> Accounting: rewritten for `apps/web` (AGT-2). The template's Serwist PWA, Sentry files, todos/examples pages, server actions and auth screens are not part of this app (PRD D7, D20, D21; OBS-3 is not done).

## Quick Reference

**When to Use**: Creating or modifying pages, layouts, route handlers, server/client components, or any file in `apps/web/`

**Key Principle**: put **new** business logic in `features/`, `core/` and `services/`. Several existing pages hold their logic in `app/` (for example `accounting/sales-invoice/page.tsx`); do not move it as a side effect (PRD zero-impact rule 5).

**Version**: Next.js 16.4 (`catalog:`), React 19.2, TypeScript 5.9, `typedRoutes: true`. Read `apps/web/AGENTS.md` (written by `next dev`, never edit it) for the bundled Next.js 16 docs.

## Directory Structure

```
apps/web/
├── app/
│   ├── layout.tsx                 # Root layout: AuthProvider > QueryProvider > ThemeProvider
│   ├── loading.tsx
│   ├── (site)/
│   │   ├── (auth)/                # login, register, reset-password, session, force-password-change
│   │   ├── (public)/              # landing page, buyer-invoice/[token]
│   │   ├── (workspace)/           # session-checked shell: dashboard, account, settings, accounting/*
│   │   └── error.tsx
│   ├── api/v1/[...path]/route.ts  # same-origin proxy to the NestJS backend
│   ├── api/_lib/backend-url.ts
│   ├── api/{accounting,ocr,setup}/ # other same-origin route handlers
│   ├── upload/                    # upload route handlers
│   └── offline-worker.js/route.ts # accounting's service worker (never modified)
├── features/[feature-name]/
│   ├── api/                       # TanStack Query hooks over the oRPC client ([feature].hooks.ts)
│   ├── components/
│   └── lib/
├── core/                          # components (ui/ = shadcn), context, hooks, lib, styles
├── services/
│   ├── better-auth/               # auth-client.ts, auth-server.ts, context/auth-provider
│   ├── orpc/                      # client.ts, orpc-server.ts, contract-types.ts, error-decoder.ts
│   ├── realtime/                  # socket client, workspace events
│   └── tanstack-query/            # query-client.ts, provider.tsx, mutation-toast.ts
├── instrumentation.ts             # register(): imports services/orpc/orpc-server
├── instrumentation-client.ts      # installs the AbortSignal compatibility shim
├── middleware.ts                  # legacy-route redirects, x-pathname / x-search headers
└── env.ts                         # @t3-oss/env-nextjs
```

There are no `features/*/server/` folders, no server actions (`"use server"`), and the web app never imports `@repo/db`. All data goes through the backend API.

## Essential Patterns

### Root Layout — Provider Nesting Order

```tsx
// app/layout.tsx (abridged)
import "@/core/styles/globals.css"
import "@/services/orpc/orpc-server"

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body suppressHydrationWarning className="antialiased">
				<AuthProvider>
					<QueryProvider>
						<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
							<BreakpointIndicator />
							{children}
							<Toaster richColors closeButton />
						</ThemeProvider>
					</QueryProvider>
				</AuthProvider>
			</body>
		</html>
	)
}
```

- `import "@/services/orpc/orpc-server"` is **not** a placeholder here: it is `server-only` and sets `globalThis.$orpc` to a client that forwards the cookie and the `x-workspace-*` headers on server-side calls.
- `app/(site)/(workspace)/layout.tsx` reads the session (`getSession()`), redirects to `/login` or the password-change page, resolves page grants (`getUserRouteAccess`) and wraps the shell in `ClientWorkspacesProvider`, `BranchWorkspacesProvider`, `RealtimeProvider` and `OfflineProvider`. Don't reorder these providers.

### Page Files

```tsx
// app/(site)/(workspace)/dashboard/page.tsx (abridged)
import { redirect } from "next/navigation"

import { isRouteAllowedByUser } from "@repo/contracts"

import { getUserRouteAccess } from "@/core/lib/user-route-access"
import { getSession } from "@/services/better-auth/auth-server"
import { InvoiceDashboard } from "@/features/dashboard/components/invoice-dashboard"

export default async function DashboardPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	// ...
	const access = await getUserRouteAccess(user.id, user.isAdmin === true, companyId)
	if (isRouteAllowedByUser("/accounting/sales-invoice", access.allowedRoutes))
		return <InvoiceDashboard companyId={companyId} userId={user.id} />
	// ...denied state
}
```

- New pages stay thin and import from `features/` or `core/`.
- Gate visibility with page grants (`@repo/contracts` `app-routes.ts`, `core/lib/route-access.ts`, `core/lib/user-route-access.ts`). Hiding a page is not authorisation; the backend rechecks (PRD D6). Never gate on a displayed role name.
- Do not add or rename route paths in `app-routes.ts` unless the ticket says so.
- Use `export const metadata: Metadata` for static metadata.

### Server Components vs Client Components

```tsx
// Server Component (default): can await getSession(), read headers()/cookies(),
// and call the backend through the server oRPC client. Never touches the database.

// Client Component: needs "use client"; uses hooks from features/*/api over `orpc`.
"use client"
```

- Server components call the backend through `services/orpc/orpc-server.ts` (cookie and workspace headers forwarded). Client components use `orpc` from `services/orpc/client.ts` through TanStack Query (see `tanstack-query-orpc`).
- Requests go through the same-origin proxy `app/api/v1/[...path]/route.ts`. Its forwarded-header list is checked by `scripts/__tests__/web-api-proxy.test.mjs` (for example it never forwards `x-forwarded-for`); change it only when the ticket says so.

### Next.js Config

`next.config.ts` (abridged):

```typescript
import "./env"

const config: NextConfig = {
	typedRoutes: true,
	distDir: process.env.NEXT_DIST_DIR || ".next",
	output: "standalone",
	devIndicators: false,
	skipTrailingSlashRedirect: true, // Engine.IO /socket.io/ upgrades
	transpilePackages: ["@repo/auth", "@repo/backend", "@repo/contracts", "@repo/db", "@t3-oss/env-core", "@t3-oss/env-nextjs"],
	typescript: { ignoreBuildErrors: true },
	async rewrites() { /* /socket.io/* -> backend */ },
	async headers() { /* X-Content-Type-Options, X-Frame-Options: SAMEORIGIN, Referrer-Policy, a minimal CSP */ },
}
```

- The build is `next build --webpack`; dev is `next dev --turbopack -p 3001`.
- The response headers and CSP are part of default-mode behaviour. Don't change them in a template port; strict headers are opt-in (API-1, `SECURITY_HEADERS_PROFILE=strict`) and E2E-4 asserts them.

> Accounting: `typescript.ignoreBuildErrors` is still on in this app. Don't rely on it: run `pnpm --filter @repo/web exec next typegen` and `pnpm --filter @repo/web typecheck`. Removing it is a separate change, not a side effect.

### Environment Variables

```typescript
// env.ts (abridged)
import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod/v4"

export const env = createEnv({
	shared: { NODE_ENV: z.enum(["development", "production", "test"]).default("development") },
	server: {
		API_BASE_URL: z.url().optional(),
		BACKEND_URL: z.url().optional(),
		API_VERSION: z.string().optional(),
	},
	client: {
		NEXT_PUBLIC_APP_URL: z.url(),
		NEXT_PUBLIC_API_BASE_URL: z.url(),
		NEXT_PUBLIC_API_VERSION: z.string(),
	},
	runtimeEnv: { /* every key destructured from process.env */ },
	skipValidation: !!process.env.CI || process.env.npm_lifecycle_event === "lint",
})
```

- Imports from `"zod/v4"`. Client keys are `NEXT_PUBLIC_*`.
- A new key goes in `env.ts`, `apps/web/.env.example` and `docs/DOMAIN-MODEL.md`, with a default equal to today's behaviour. Some opt-in flags are read straight from `process.env` so Next.js inlines them (for example `NEXT_PUBLIC_SHOW_ERROR_REFERENCE` in `services/orpc/client.ts`, `FORWARD_CLIENT_ADDRESS` in `orpc-server.ts`).

### Fonts and styles

No `next/font` in the root layout. Fonts are declared in `core/styles/globals.css` (`@font-face` "Workspace Inter", `--font-sans`). See `tailwind-shadcn`.

### File Naming Conventions

| Type            | Convention   | Example                                              |
|-----------------|--------------|------------------------------------------------------|
| Components      | kebab-case   | `credit-memo-workspace.tsx`, `invoice-dashboard.tsx` |
| Hooks           | kebab-case   | `use-realtime-refresh.ts`, `use-mobile.ts`           |
| Query hooks     | kebab-case   | `users.hooks.ts`                                     |
| Folders         | kebab-case   | `branch-workspaces/`                                 |
| Pages           | `page.tsx`   | `app/(site)/(workspace)/dashboard/page.tsx`          |
| Layouts         | `layout.tsx` | `app/(site)/(workspace)/layout.tsx`                  |
| Route handlers  | `route.ts`   | `app/api/v1/[...path]/route.ts`                      |
| Unit tests      | `*.test.ts(x)` | Vitest, `pnpm --filter @repo/web test`             |

## Accounting rules that bind every page

- Money is rendered from decimal strings; never compute an authoritative total with `number` (P05).
- Business dates display in Asia/Manila (P06). The next invoice number is informational (P07).
- Loading, empty, denied, failed, offline and unconfirmed are distinct states; disable duplicate submission (P08, P11).
- On a workspace switch, the old workspace's records, PDFs and drafts must not be shown (P03). "All branches" is reporting only (P04).
- Only prepared draft invoices work offline (`features/offline/`, P12). Don't add a PWA library or persisted query cache.
- No UI changes (copy, error pages, layout) in template ports without product sign-off (PRD D20, D21).

## Key Rules

1. **No barrel files** in `apps/` — import directly from specific files
2. **Co-locate types** with code that uses them
3. **New business logic in `features/`**; keep new `page.tsx` files thin
4. **Use `@/` path alias** for imports within `apps/web/`
5. **Always use `pnpm`** — never npm, yarn or npx
6. **`"use client"` only when needed** — default to server components
7. **Never import `@repo/db`** from the web app
