# Collect a payment on a charge invoice (COL-1)

Scope approved by product on 2026-12-12: `docs/collections-scope.md` (PRD D1).

## Where

- **Invoice detail** (`/invoices/<id>`): "Collect payment" appears on an issued **charge** invoice that still has a balance (`canCollect`). It is disabled, with the reason, in a read-only or All branches workspace, and while access is being rechecked after a resume. Without `collection.payment.record` it is hidden.
- **Collection form** (`/invoices/<id>/collect`, `CollectionScreen`).

## Form

- **From the server** (`salesInvoices.get`, `Cache-Control: no-store`, never cached): total due, paid so far, the withholding on the invoice, the balance due, and the collections already recorded (`payments`).
- **Fields:** tender; cash or amount received; the amount applied (it follows what was received, up to the balance less withholding, until it is typed); withholding (optional, not cash); reference (required for every tender but cash). The change and the balance after are previews in exact cents, never a `double` (P05).
- **Checks before sending** (`CollectionDraft.problems`, the server's rules):
  - something must be applied or withheld;
  - applied can't be more than received;
  - applied plus withholding can't be more than the balance;
  - a non-cash tender must equal the amount applied and needs its reference.
- **Confirmation:** a dialog lists the tender, the amounts, the change and the balance after. Cancel sends nothing.
- **Result:** "Collection recorded", with the server's receipt, received, applied, withholding, change and new balance. Done returns to the invoice, whose balance is read fresh.

## Write safety (RF-3)

- The `operation_record` (UUID and exact payload, kind `collection.record`) is saved **before** dispatch, and its UUID is the `Idempotency-Key`.
- **Replay-safe** (proven by `collection-record.e2e-spec.ts`). A lost answer is resent once with the same key. A second loss locks the form ("may or may not be recorded"), and Try again sends the stored payload.
- **Reopening the form** finds any unanswered `collection.record` for that invoice (`OperationRecordStore.unresolved`) and stays locked. No other collection can be entered until the first is settled (AC3).
- **A refusal** (400, 403) settles the record as refused and refreshes the balance. A 403 shows denied.

## Offline (AC4)

Collections are online only. The form needs the balance read fresh, so offline it shows the offline state and no action. Nothing is queued (P12). A dropped connection on send is treated as unknown, never as "not sent".

## Server

`PaymentsController` (`apps/backend/src/modules/v1/payments/payments.controller.ts`) mounts only `payments.create`:
- under `/api/v1` (the contract is prefixed as `v1Contract` does);
- behind `@RequireAnyPage("/accounting/sales-invoice")` and `@AuditPageDenial({ module: "payments", entityName: "Collection" })`;
- with `requireCompanyBranchScope({ write: true, requireConcrete: true })` and `assertRecordBranch` on the invoice;
- with the receiver taken from the session.

The settlement itself is the existing `PaymentsService.create`, unchanged. The contract is exposed to the backend through the new sub-path `@repo/contracts/payments-contract`.
