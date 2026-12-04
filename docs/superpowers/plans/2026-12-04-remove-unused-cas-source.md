# Remove unused CAS source implementation plan

**Goal:** Physically remove the legacy CAS application files and contracts that the invoice product no longer uses.

**Architecture:** Trace retained runtime, route, worker and command imports before deletion. Preserve internal providers needed by invoices, archived source facts and the shared database structures. Narrow the public contract registry to the active application; keep required internal schema/type dependencies separate.

**Tech stack:** Next.js, NestJS, TypeScript/oRPC, Drizzle/PostgreSQL; existing Node/Jest verification.

**Spec:** The user's instruction to remove the leftover files and code, preserving the invoice-only product and database/schema from the existing conversation.

## Global constraints

- No database push, migration, seed, reset, financial write, email or BIR dispatch during cleanup.
- Preserve database schema definitions and migrations byte for byte.
- Preserve the unrelated working changes in `apps/web/next.config.ts`, `pnpm-lock.yaml` and `pnpm-workspace.yaml`.
- Retain Dashboard, Invoice, Credit Memo, authentication, company/branch/team setup, OCR, offline drafts, paper-source copies, reports, archives and gated BIR support.
- Retain invoice posting, internal settlement and credit/refund dependencies.
- Do not include credentials, database exports or private audit manifests in Git.

## Tasks

- [x] Audit frontend/backend/contracts and record the removal manifests outside Git.
- [x] Remove unreachable backend CAS modules/controllers/tests; preserve retained providers and CLI support.
- [x] Remove unused frontend pages/features/components/assets and stale navigation/offline metadata.
- [x] Remove unused public contracts and feature schemas, preserving shared DB types and private provider types.
- [x] Remove obsolete CAS-only scripts/tests and legacy reset-style demo seeds; retain the current invoice/account import commands.
- [x] Check retained imports, build/typecheck all affected applications and run relevant isolated regression suites.
- [x] Review the complete deletion diff, verify schema/user-file hashes and prepare cleanup documentation for GitHub delivery.

## Review focus

Dynamic Next.js routes and browser workers are entrypoints even without imports. Invoicing still needs internal financial providers. Migration-owned structures and type-only DB imports remain preserved. A deleted feature's tests may be retired, but mixed invoice security tests must retain their invoice assertions. Generated build outputs must not mask missing source imports.
