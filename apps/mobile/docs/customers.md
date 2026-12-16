# Customers (SET-7)

Setup › Customers (`/more/customers`) lists the company's customers and adds,
edits, archives and restores them (M21, G06). Inline customer creation in the
invoice editor is out of scope (deferred).

## Fields

| Field        | Server key       | Rule (server and form)                                                  |
| ------------ | ---------------- | ----------------------------------------------------------------------- |
| Customer no. | `customerNo`     | Required; unique in the company (409 "Customer number already exists…") |
| Type         | `type`           | Walk-in, Individual, Company or Government                              |
| Name         | `name`           | Required                                                                |
| TIN          | `tin`            | Required unless Walk-in                                                 |
| Email, phone | `email`, `phone` | Required unless Walk-in on the form only (see below)                    |
| Address      | `address`        | Required unless Walk-in                                                 |
| Credit limit | `creditLimit`    | Zero or more, at most two decimals; empty is 0.00                       |
| AR status    | `arStatus`       | Cash Only, Good Standing, Watchlist or Blocked                          |
| Status       | `status`         | Active, Draft, For Review or Archived                                   |
| Notes        | `notes`          | Optional                                                                |

The server's rules are the published DTO `CustomerSaveSchema`
(`packages/contracts/src/customer-dto.ts`). Today's web bodies still parse:
the Customers page create and edit and the Sales Invoice manual customer.
Email and phone stay a form rule because the Sales Invoice manual customer
sends them empty.

## Load and save

- **Load:** `GET /workspace-data/customers`. Archived and inactive customers
  are behind the "Show archived and inactive" filter.
- **Save:** `POST /workspace-data/customers` `{mode, id?, ...draft}`, the
  adapter the web uses. The draft is the whole loaded record with the edits.
- **Archive and restore** are saves with `status` Archived or Active, after a
  confirmation. An archived customer keeps its issued invoices.
- The write is registered but not replay-safe (`customer.save`, see
  [`write-operations.md`](write-operations.md)): it is never resent
  automatically. One key per save is kept until the server answers.

## The walk-in record (AC2)

The protected walk-in record's number, type, name and status can't be
changed, and it can't be archived. The form locks those fields and has no
Archive. The server answers 409 naming the field if a save tries, and never
creates a new protected record (400).

## Issued invoices (AC3)

Editing a customer never changes an issued invoice: the archived PDF's
snapshot (`transaction_documents.snapshot`) keeps the buyer's name, TIN and
address as they were at issue. The invoice list and the print preview of a
not-yet-archived invoice read the live customer name.

## Blocked customers (AC4)

The server reads the customer's current AR status. A Blocked customer is
refused when an invoice is saved for it and when it is posted, even if the
phone's cached list still shows the customer as usable.

## Errors

| Answer                   | Shown                                                                                                 | Entries |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | ------- |
| 400 with `field`         | The server's message on that field; "Not saved. Check the highlighted field."                         | Kept    |
| 400 for another field    | "Not saved: <server message>"                                                                         | Kept    |
| 403                      | "Not saved. The server did not accept this change for your account in this workspace." Never retried. | Kept    |
| 409 (walk-in, duplicate) | "Not saved: <server message>"                                                                         | Kept    |
| Lost answer              | "The answer was lost…"; the next save sends the same key                                              | Kept    |
| Any other failure        | "Not saved. Your entries are kept. Try again."                                                        | Kept    |

## Access (AC5)

- **Who sees it:** the customers page grant; without it, "You don't have
  access" and nothing is loaded.
- **Who can edit:** `setup.customer.manage`, which a read-only workspace (G08)
  never has. Otherwise there is no Add and the fields are locked.
- **Server:** a forced save without the grant, without write authority, or
  from a read-only workspace answers 403 and is audited once (`module setup`,
  `Customer`; proof in `apps/backend/test/setup-read-only.e2e-spec.ts`).

## Tests

- `test/customers_test.dart`: parsing, the form rules, field refusals, the
  walk-in record, 403 (never retried), no grant and read-only workspace.
- Backend: `customers-dto.spec.ts` (DTO, web bodies, walk-in, duplicates),
  `customers-issued-invoice.spec.ts` (AC3), `blocked-customer.spec.ts` and
  `manual-invoice-lines.spec.ts` (AC4), `setup-read-only.e2e-spec.ts` (AC5)
  and `mobile-idempotency.e2e-spec.ts` (customer.save).
