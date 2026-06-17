# Module Tasks: Accounting Home and Navigation

Routes: `/accounting`, `/dashboard`, `/accounting/*`  
Source story: `QBY-NAV-001`  
Priority: P0

## Scope

Provide reliable navigation for the single Super Administrator role and prevent blank pages.

## Tasks

- [ ] Make `/accounting` load a real page or redirect to `/accounting/company-profile`.
- [ ] Preserve setup gating for `/dashboard` and operating modules.
- [ ] Allow setup module routes while setup is incomplete.
- [ ] Keep all accounting sidebar items visible to Super Administrator.
- [ ] Remove non-superadmin role checks from accounting navigation.
- [ ] Add active route highlighting for every accounting page.
- [ ] Add breadcrumbs for module pages where the shell supports them.
- [ ] Add loading state while session and setup status are resolving.
- [ ] Add error state if session/setup data fails to load.
- [ ] Prevent redirect loops between login, password change, setup, dashboard, and accounting routes.
- [ ] Add direct links to required setup pages from setup incomplete state.

## Route Coverage

- [ ] `/accounting`
- [ ] `/dashboard`
- [ ] `/accounting/company-profile`
- [ ] `/accounting/chart-of-accounts`
- [ ] `/accounting/tax-configuration`
- [ ] `/accounting/branch-setup`
- [ ] `/accounting/pos-terminals`
- [ ] `/accounting/products-services`
- [ ] `/accounting/customers`
- [ ] `/accounting/users-roles`
- [ ] Every sales, finance, books, reports, audit, and BDR route.

## Tests

E2E spec: `apps/web/e2e/03-accounting-navigation.spec.ts`

- [ ] Incomplete setup can open setup pages.
- [ ] Incomplete setup cannot open sales/finance/books pages.
- [ ] Complete setup can open every accounting page.
- [ ] `/accounting` does not render blank.
- [ ] Sidebar active state works for nested pages.

## Done

- [ ] Super Administrator has predictable access to every page without role noise or blank screens.
