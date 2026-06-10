# Module Tasks: Finance Redirect

Route: `/accounting/finance`  
Source story: `QBY-FIN-LEG-001`  
Priority: P2

## Scope

Handle the legacy finance route without blank screens or confusing navigation.

## Tasks

- [ ] Decide whether `/accounting/finance` redirects or becomes a finance landing page.
- [ ] If redirecting, send users to `/accounting/accounts-payable` or the approved finance overview.
- [ ] If creating a landing page, show finance module cards for AP, AR, billing, treasury, reconciliation, and tax management.
- [ ] Preserve setup gating.
- [ ] Preserve Super Administrator access.
- [ ] Show loading state during redirect if needed.
- [ ] Avoid redirect loops.
- [ ] Track route usage if existing analytics/events support it.

## Validation

- [ ] Direct route load must not show a blank page.
- [ ] Route must not bypass setup gate.
- [ ] Route must not require any removed role.

## Data, Audit, Seed, And Tests

- [ ] No seed required unless building a finance landing page with metrics.
- [ ] No audit required unless route usage tracking is implemented.
- [ ] Test incomplete setup redirect, complete setup redirect/landing, and direct route load.

## Done

- [ ] `/accounting/finance` has a deliberate behavior and no blank screen.
