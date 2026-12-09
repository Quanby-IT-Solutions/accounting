# Approved navigation

The mobile arrangement from guide §1. It changes where things are, not who may use them: every destination keeps the web's page grant and workflow. FND-4 builds the shell from this document.

## Main navigation

| Tab          | Destination                                                          | Web route (page grant)      |
| ------------ | -------------------------------------------------------------------- | --------------------------- |
| Dashboard    | Financial overview, filters, matching invoices, CSV export           | `/dashboard`                |
| Invoices     | Register, create/edit draft, detail, saved PDFs                      | `/accounting/sales-invoice` |
| Credit Memos | Source invoice, request, approval, posting, memo PDF, linked refunds | `/accounting/credit-memo`   |
| More         | Everything below                                                     | —                           |

## More

**Setup**: the same eight destinations, in the web's order (`apps/web/core/components/sidebar/invoice-navigation.ts`):

| #   | Destination           | Web route                       |
| --- | --------------------- | ------------------------------- |
| 1   | Company Profile       | `/accounting/company-profile`   |
| 2   | Invoice Setup         | `/accounting/invoice-setup`     |
| 3   | Tax Settings          | `/accounting/tax-configuration` |
| 4   | Branch & Numbering    | `/settings/branches`            |
| 5   | Terminals             | `/accounting/pos-terminals`     |
| 6   | Customers             | `/accounting/customers`         |
| 7   | Products and Services | `/accounting/products-services` |
| 8   | User Management       | `/accounting/user-management`   |

**Offline and downtime** (under More, or as contextual links from an invoice):

| Destination      | Web route                                                     |
| ---------------- | ------------------------------------------------------------- |
| Offline Queue    | the device's draft queue (no web page; `offline-protocol.md`) |
| Downtime Records | `/accounting/manual-invoices`                                 |
| Reconciliation   | `/accounting/offline-reconciliation`                          |
| Downtime Report  | `/accounting/reports/invoices-issued-during-downtime`         |

**Account**: profile, password and security, sign out with pending-work handling (PRD D3).

## Workspace shell

Company and branch selection stay reachable from the shell header, as on the web (M04). "All branches" is a reporting context only and never issues (P04).

## Rules

- **Visibility comes from page grants**, read from `GET /api/v1/workspace-data/route-access` → `allowedRoutes`. Hide a destination the user isn't granted. Hiding isn't authorization: the server rechecks every request (PRD D6). Never unlock a destination from a role label.
- A **read-only workspace** (`isReadOnlyWorkspace`) shows the same destinations with mutations hidden (G08).
- **Gated features** (`gated-features.md`) never get a destination, even if a route or contract exists.
- Don't add destinations for retired modules (procurement, purchasing, payroll, general ledger, tax-return filing, subscription billing, platform operations; guide §1).
