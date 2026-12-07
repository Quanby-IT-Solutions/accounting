---
description: Co-locate types with their usage instead of separate type-only files
globs: ["apps/**/*.ts", "apps/**/*.tsx"]
alwaysApply: true
---

# Co-locate Types Rule

## Rule: Avoid New Type-Only Files

**Guideline:** Do NOT create new files that only contain type definitions. Co-locate types with the code that uses them.

**Scope:** Application code in `apps/`. Shared packages (`packages/`) have different requirements.

> Accounting: a few type-only files already exist (`apps/web/features/offline/lib/types.ts`, `apps/backend/src/modules/ocr/ocr.types.ts`, `paddleocr.types.ts`, `modules/v1/workspace-data/types.ts`, `modules/v1/users/email/types.ts`, `apps/backend/src/types/multer.d.ts`). Leave them; you may add a type to one when it belongs there. Do not move or split them as a side effect (no forced churn).

### What are Type-Only Files?

Files that contain only TypeScript types, interfaces or enums without runtime code:

```typescript
// ❌ BAD - New type-only file (features/dashboard/lib/dashboard.types.ts)
export interface DashboardFilter {
	period: string
	branchId: number | null
}
```

### Why Avoid Them?

1. **Context loss**: types are separated from the code that uses them
2. **Navigation overhead**: you jump between files to understand a type
3. **Drift**: types and implementation get out of sync
4. **File proliferation**: many small files that could be consolidated

### Preferred Approach

**✅ GOOD - Types with their usage:**

```typescript
// features/dashboard/components/invoice-status-card.tsx
interface InvoiceStatusCardProps {
	status: "draft" | "posted" | "cancelled"
	count: number
}

export function InvoiceStatusCard({ status, count }: InvoiceStatusCardProps) {
	// ...
}
```

**✅ GOOD - Types derived from contracts:**

```typescript
// features/users/api/users.hooks.ts
import type { V1Inputs } from "@/services/orpc/contract-types"

type SecurityEventsFilter = V1Inputs["securityEvents"]["list"]
```

**✅ GOOD - Shared types next to shared logic:**

```typescript
// features/branch-workspaces/lib/branch-workspace-session.ts
export type BranchSelection = number | null

export function validBranchPreference(value: unknown, allowed: readonly number[]): BranchSelection {
	// ...
}
```

### Exceptions

#### Monorepo package exceptions

1. **`packages/contracts/`** - Zod schemas (`*.schema.ts`) and shared types consumed by several apps
2. **`packages/db/src/schema.ts`** - Drizzle schema (never modified)
3. **`packages/auth/src/index.ts`** - Auth type re-exports

#### General exceptions

4. **Shared across 3+ features** - types used by many features within an app
5. **Generated types** - from OpenAPI, Drizzle, Better Auth or Next.js (`next-env.d.ts`, typegen)
6. **Ambient declarations** - `*.d.ts` that augment third-party modules (`multer.d.ts`)

### File Organization (within apps)

- Put types in the same file as the component or function that uses them.
- Shared types within a feature go in that feature's `lib/`.
- Types shared across features go in `core/lib/` (web) or `common/` (backend).
- Name files by purpose, not "types".
- For API shapes, derive from `@repo/contracts` (`V1Inputs`, `V1Outputs`, `z.infer`) instead of redeclaring them.
