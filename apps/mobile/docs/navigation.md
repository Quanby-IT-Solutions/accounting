# Approved navigation

The mobile arrangement from guide §1. It changes where things are, not who may use them: every destination keeps the web's page grant and workflow. FND-4 builds the shell from this document.

## Main navigation

| Tab          | Destination                                                          | Web route (page grant)      |
| ------------ | -------------------------------------------------------------------- | --------------------------- |
| Dashboard    | Financial overview, filters, sales movement, CSV export              | `/dashboard`                |
| Invoices     | Register, create/edit draft, detail, saved PDFs                      | `/accounting/sales-invoice` |
| Credit Memos | Source invoice, request, approval, posting, memo PDF, linked refunds | `/accounting/credit-memo` (opened by either invoice grant, as on the server; CRD-1) |
| Audit Trail  | Who did what and when, with the reference, before and after values, Print, Save as PDF and CSV | `/accounting/audit-trail` (RON-364; `accounting.audit.view`) |
| Setup        | Everything below; always shown                                       | —                           |

The five tabs are the web's menu (RON-416). A tab the user may not open is not shown. The Audit Trail tab keeps its earlier path, `/more/accounting-audit`, and Setup keeps `/more`, so old links, search results and notifications still open. In the bottom bar a two-word label takes two lines and a label too wide for its tab is set smaller (`FloatingPillBottomNav`), so the five stay whole at 360x640 and 200 % text.

## Setup

The web's eight setup items, in its order (`apps/web/core/components/sidebar/invoice-navigation.ts`):

| #   | Destination           | Web route                       |
| --- | --------------------- | ------------------------------- |
| 1   | Company Profile       | `/accounting/company-profile`   |
| 2   | Invoice Setup         | `/accounting/invoice-setup`     |
| 3   | Tax Settings          | `/accounting/tax-configuration` |
| 4   | Branch & Numbering    | `/settings/branches`            |
| 5   | Customers             | `/accounting/customers`         |
| 6   | Products and Services | `/accounting/products-services` |
| 7   | User Management       | `/accounting/user-management`   |
| 8   | Taxpayer Data Export  | `/accounting/taxpayer-export` (SET-17; shown with `setup.taxpayer.export`, [taxpayer-export.md](taxpayer-export.md)) |

Platform and firm administrators also see, after these, Client Workspaces, Onboarding Applications, Operations Report, Incident Reports and Release Log.

**Not on the menu** (`DestinationGroup.unlisted`): Terminals (`/accounting/pos-terminals`) is opened from Search, and Service Notices from Support or Search.

**Offline and downtime** (RON-417, `DestinationGroup.offline`) are in the Invoices tab, not in Setup. The drafts waiting on the phone are the "Waiting to sync" group above the invoice list ([offline-sync.md](offline-sync.md)). The tab's "More actions" menu opens Prepare for offline, Saved records and the pages below, each by its own grant:

| Destination      | Web route                                                     |
| ---------------- | ------------------------------------------------------------- |
| Downtime Records | `/accounting/manual-invoices`                                 |
| Reconciliation   | `/accounting/offline-reconciliation`                          |
| Offline Audit Trail | the offline and numbering events only (RON-360, no web page); the general trail is the Audit Trail tab |
| Downtime Report  | `/accounting/reports/invoices-issued-during-downtime`         |

- **Paths are unchanged.** Every one is still `/more/...`, lights the Invoices tab, and Back returns there. `/more/offline-queue` opens the Invoices tab; its `new`, `prepare` and `records` pages open as before.
- **Without the Invoices tab** (no invoice grant), Setup lists the pages above that the user may open, and "Offline Queue" while a draft on the phone is not synced. That user still gets the Offline Queue page itself.

Setup then shows, below the eight items:

**Account**: the card names who is signed in; profile, password and security, [delete my account](account-deletion.md) (ACC-5), sign out with pending-work handling (PRD D3).

**Support** (SUP-1, SUP-2, [support.md](support.md)): Support (`/accounting/support-tickets`), which opens Service Notices (`/accounting/service-notices`), in any company workspace, as on the web.

**Take a tour** (RON-370, [page-tour.md](page-tour.md)): a text button under Sign out, shown to every signed-in user. It opens the page tour again and needs no grant.

**Open-source licences** (BRAND-3): a row above Sign out, shown to every signed-in user. It needs no grant and makes no request. It opens Flutter's licence page (`showLicensePage`) over the shell; it is not a destination and has no route.

## Workspace shell

Company and branch selection stay reachable from the context banner under the app bar, as on the web (M04). "All branches" is a reporting context only and never issues (P04). See `workspace-switch.md` (WSP-1).

## Rules

- **Visibility comes from page grants**, read from `GET /api/v1/workspace-data/route-access` → `allowedRoutes`. Hide a destination the user isn't granted. Hiding isn't authorization: the server rechecks every request (PRD D6). Never unlock a destination from a role label.
- A **read-only workspace** (`isReadOnlyWorkspace`) shows the same destinations with mutations hidden, or disabled with the reason (G08).
- **Gated features** (`gated-features.md`) never get a destination, even if a route or contract exists.
- Don't add destinations for retired modules (procurement, purchasing, payroll, general ledger, tax-return filing, subscription billing, platform operations; guide §1).

## Implementation (FND-4)

| Piece                                                                                                                                                                                          | File                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Capability keys, computed from server facts exactly as the DOMAIN-MODEL table says                                                                                                             | `lib/core/access/capabilities.dart`         |
| Reading the facts: `GET /workspace-data/route-access` (`allowedRoutes`) and the session (`isReadOnlyWorkspace`, `isFirmAdmin`, `isAdmin`, `workspaceRole`, `isClientWorkspace`), per workspace | `lib/core/access/access_provider.dart`      |
| Destinations, their visibility rule and their placeholder action                                                                                                                               | `lib/core/navigation/destinations.dart`     |
| Shell (bottom navigation, Setup, denied deep links, leaving a revoked destination)                                                                                                              | `lib/core/navigation/shell/app_shell.dart`  |
| Shared P11 states: loading, refreshing, empty, denied, failed, offline, unconfirmed                                                                                                            | `lib/shared/widgets/states/view_state.dart` |

- **Tabs** use their `*.view` key (`dashboard.report.view`, `invoice.register.view`, `credit.memo.view`, `accounting.audit.view`). Setup destinations need only their page grant, as on the web; Invoice Setup and Branch & Numbering follow the web's wider rule (`isRouteAllowedByUser`). The Offline Queue opens in any company workspace, so unsynced drafts are never hidden.
- **Mobile paths** are `/dashboard`, `/invoices`, `/credit-memos`, `/more` and `/more/<destination>`. Only these exact paths are accepted as a sign-in return-to.
- **Deep links** to a destination the user may not see show the denied state, never the screen. The exception is Account, which opens read-only without `account.profile.manage` ([account-profile.md](account-profile.md), ACC-6).
- **Read-only workspaces**: an action whose key is missing only because of `isReadOnlyWorkspace` is shown disabled with the reason "This workspace is read-only. Changes, uploads and retries are turned off." Any other missing key hides it.
- **Refresh**: grants are re-read for every new workspace, on app resume (after more than 60 s away, as part of the full session and workspace check in [resume-revalidation.md](resume-revalidation.md)), on a tab tap, and on pull-to-refresh in Setup. While a refresh runs, the earlier screen stays with a progress bar (refreshing). If the new grants take away the destination on screen, the shell goes to the first allowed tab and says "You no longer have access to …". A server change to a user's grants also ends their sessions (`users.update`), so in practice the next request signs them out and the next session carries the new grants; the shell handles both.
- **Failures** map to P11 states by status and type only: 403 is denied, timeouts and lost connections are offline (never a sign-out, P01), anything else is failed, with Retry.
- `setup.branch.manage` checks write on `/accounting/company-profile`, the grant the server checks when branches are saved (DOMAIN-MODEL table).

## Transitions (UIUX-P4)

- A sub-screen opens along the shared axis (Android; iOS keeps its push and
  the swipe back). A tab replaces a tab with a fade through.
- With reduced motion there is no transition.
- Forms hide the navigation pill; the collection form now does too.
- The rules and tokens are in `docs/brand.md`, "Layout, status and motion".
