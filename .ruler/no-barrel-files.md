---
description: Prohibition of new barrel files (index.ts/js files that re-export)
globs: ["**/*.ts", "**/*.js", "**/*.tsx", "**/*.jsx"]
alwaysApply: true
---

# No Barrel Files Rule

## Rule: No New Barrel Files in Applications

**Guideline:** Do NOT create barrel files (`index.ts`/`index.js` files that only re-export) in application code.

**Scope:** Code in `apps/`. Package entrypoints are an allowed exception.

> Accounting: two backend barrels already exist (`apps/backend/src/modules/v1/users/dto/index.ts`, `apps/backend/src/modules/v1/users/email/index.ts`). Leave them and their importers as they are; do not add more and do not refactor them as a side effect (no forced churn).

### What are Barrel Files?

```typescript
// ❌ BAD - Barrel file in apps/
export { InvoiceTable } from "./invoice-table"
export { InvoiceFilters } from "./invoice-filters"
```

### Why Avoid Them?

1. **Bundle size**: they defeat tree-shaking, which matters for the web client bundle (`scripts/check-client-bundle.mjs`)
2. **Performance**: unnecessary module loading
3. **Indirection**: harder to trace imports and dependencies
4. **Maintenance**: constant updates when exports change

### Acceptable Alternatives

```typescript
// ✅ GOOD - Direct imports
import { InvoiceFilters } from "./components/invoice-filters"
import { InvoiceTable } from "./components/invoice-table"
```

### Exceptions

**Framework-required entrypoints:**

- Next.js: `page.tsx`, `layout.tsx`, `route.ts`, `middleware.ts`
- NestJS: `main.ts`

**Package entrypoints (required for workspace imports):**

- `packages/auth/src/index.ts` - `@repo/auth`
- `packages/contracts/src/index.ts` and `contracts.ts` - `@repo/contracts`

> Accounting: `@repo/db` has no `index.ts` and no `schema/index.ts`; its sub-paths (`./client`, `./schema`, ...) map straight to files in `package.json` `exports`. Keep it that way.

**Configuration files with logic** - files with real logic, not only re-exports.

### Enforcement (within apps)

- No new `index.ts`/`index.js` in component, utility or feature directories.
- Import directly from the file you need.

### Enforcement (within packages)

- At most one root `src/index.ts` per package; add further public files as explicit `exports` sub-paths, not sub-directory barrels.
- Keep internal modules out of the public API.
