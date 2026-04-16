# Development Process Guide

## Delivery Rule

Implement finance and TOR-related work using the repository as the technical source of truth. The documented TOR describes business intent; the repo defines the delivery architecture.

## Required Workflow

1. Start with schema and persistence design.
2. Define or update contracts and validation schemas.
3. Implement backend services and controllers/modules.
4. Implement or update web hooks and module pages.
5. Seed realistic sample data.
6. Run build and verification checks.
7. Update docs when scope or module status changes.

## Architecture Rules

### Schema-first

- Repeating finance or document rows must live in normalized detail tables.
- Do not add JSON arrays for finance line items.
- Transitional collection-backed pages are allowed only for modules explicitly marked as placeholder or transition-stage.

### Contract-first

- New data-backed modules must expose typed contracts under `packages/contracts/src/modules/v1/`.
- Backend services should implement those contracts through Nest + oRPC.
- Web modules must consume those contracts through the shared oRPC client.

### Frontend composition

- Keep page containers thin.
- Put reusable workbench logic in `apps/web/features/.../components/`.
- Prefer shared module patterns over bespoke one-off page logic when workflows are structurally similar.
- When a page is still collection-backed, use `useGamCollectionState` instead of mock-only local state.

## Finance-Core Implementation Rules

- The old `lguFms` slice is deprecated and must not be expanded.
- New finance domains are:
  - `budgetProposals`
  - `budgetAllocations`
  - `fundReleases`
  - `revenueCollections`
  - `expenditureReports`
  - `auditReports`
- Each domain must have:
  - dedicated table pair
  - dedicated contract route
  - dedicated backend module
  - dedicated web module entry in the finance hub
- Cross-document references should be modeled explicitly with source-document fields before introducing deeper coupling.

## Seed Data Rules

- Seed realistic records for each finance domain.
- Seed shared finance master data such as fiscal years, fund sources, and chart accounts.
- Transitional modules that are still collection-backed should be seeded only if they already participate in bootstrap workflows.
- Do not make the new finance UI depend on deprecated `lguFms` seed data.

## Testing Gates

Before closing a finance-related change:

- `packages/contracts` must typecheck.
- `packages/db` must typecheck.
- `apps/backend` must build.
- `apps/web` must build.
- Module routes should load without relying on mock-only UI state.

## Definition of Done

A finance or TOR-related module is done when:

- Persistence exists and matches the documented structure.
- Request/response validation exists.
- Backend CRUD and lifecycle actions are wired.
- The web page can list, create, edit, and review records as applicable.
- Seed data demonstrates the module.
- Search/navigation still reaches the module.
- Documentation reflects the module’s actual repo status.

## Transitional Policy

- Collection-backed modules are acceptable only for placeholder operational workflows being activated quickly.
- Finance-core modules are not allowed to remain collection-backed; they must use dedicated schema tables.
- Deprecated modules may remain in the repo temporarily for compatibility, but navigation and primary workflows must point to the replacement modules.
