# Write register (WSP-3)

Every write the mobile app sends is listed here before it may be resent
automatically (P08, P09, PRD D15). A row is **replay-safe** only when
`apps/backend/test/mobile-idempotency.e2e-spec.ts` proves it against the real
backend: the same key and body return the stored answer and take effect once,
and a changed body with the same key is refused with 409.

## How a registered write is sent

- **One key per intent.** The app makes a random UUID v4 (`newIdempotencyKey`,
  `lib/services/api/idempotency_interceptor.dart`). A retry of the same intent
  reuses it; a changed request is a new intent with a new key.
- **Header.** `IdempotencyInterceptor` adds `Idempotency-Key` to a write that
  carries a key in its options (`writeOptions`). The backend's global
  `IdempotencyInterceptor` stores the answer per user, company and key, in
  `gam_page_collections`, module `idempotency-receipts`.
- **Lost answer.** `sendWrite` resends once, with the same key, only when the
  operation is replay-safe and the answer was lost in transport (connection
  error or timeout with no response). A refusal, paused writes (WSP-4) or a
  second loss reach the screen.
- **After a failure,** the screen shows the server's current state. A retry
  tap keeps the same key until the server answers, so it is the same intent.
- **Never queued.** Nothing is stored and replayed later (P12).

## Rows

| Operation                | Endpoint                        | Body                                                          | Key                                     | Replay-safe                                                                                                                                                | Proof                                                     | Ticket |
| ------------------------ | ------------------------------- | ------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------ |
| `setup.skipStep`         | `POST /setup/skip-step`         | `{step}`                                                      | per step tapped                         | **Yes**: same key returns the stored state and the row is not written again; a different step with that key is a 409. The write itself is a set union.     | `mobile-idempotency.e2e-spec.ts` › setup.skipStep         | WSP-3  |
| `setup.finishOnboarding` | `POST /setup/finish-onboarding` | `{}`                                                          | per tap                                 | **Yes**: same key returns the stored answer; `finished_at` is set once (`COALESCE`), even under a new key.                                                 | `mobile-idempotency.e2e-spec.ts` › setup.finishOnboarding | WSP-3  |
| `setup.saveCompany`      | `POST /setup/save-step`         | `{step: "company", draft}` (the loaded record with the edits; since SET-2 also the permit, tax relief, registered-tax and logo fields) | per edit, kept until the server answers | **Yes**: same key and body return the stored answer and the company is not updated again (`updated_at` unchanged); a changed draft with that key is a 409. | `mobile-idempotency.e2e-spec.ts` › setup.saveCompany      | SET-1  |
| `tax.create` | `POST /setup/save-step` | `{step: "tax", draft}` (code, name, treatment, rate, dates, default, notes, `status: "Active"`) | per save, kept until the server answers | **No**: not resent automatically. The replay test is not written for this row; a lost answer is shown, and the next Save tap sends the same key (an existing code is a 409). | none yet (`setup-tax-settings.e2e-spec.ts` covers the save, not a replay) | SET-4 |
| `tax.update` | `PATCH /setup/records/tax/{id}` | the loaded record with the edits (hidden mappings and status kept) | per edit, kept until the server answers | **No**: not resent automatically. | none yet | SET-4 |
| `tax.status` | `PATCH /setup/records/tax/{id}/status` | `{status: "Active" \| "Archived"}` | per tap | **No**: not resent automatically. Only the status changes. | none yet | SET-4 |
| logo preparation (not a `WriteOperation`) | `POST /setup/prepare-company-logo-upload` | `{}` | **none**: no `Idempotency-Key`, one request per pick | Never resent. It only creates the draft company when none exists. | `company_permits_logo_test.dart` | SET-2 |
| logo upload (not a `WriteOperation`) | `POST /upload/single?folder=profile` | multipart `file` | **none**: no `Idempotency-Key`, one request per pick | Never resent. A second pick stores a second file; the profile keeps only the URL that is saved. | `company_permits_logo_test.dart` | SET-2 |
| `setup.saveTemplate` | `PUT /sales-invoice-official-receipt/receipt-template/{companyId}` | the loaded template with the edits, plus `invoiceNumberDigits` | per save, kept until the server answers or the entries change | **No**: not resent automatically. The replay test is written but has not run; a lost answer is shown, and the next Save tap sends the same key. | `setup-template.e2e-spec.ts` (written, not run: no Docker) | SET-3 |
| template logo upload (not a `WriteOperation`) | `POST /upload/single?folder=receipt-template-logos` | multipart `file` | **none**: no `Idempotency-Key`, one request per tap | Never resent. A second upload only leaves an unused file; the template changes only on Save. | none | SET-3 |
| `branch.save` | `POST /einvoice/branches` | `{id?, code, name, address, tinBranchSuffix?}` | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run. | `setup-branch-numbering.e2e-spec.ts` (written, not run) | SET-5 |
| `branchSeries.save` | `POST /einvoice/branch-series` | `{branchCode, documentType, prefix?, startNo, nextNo, endNo, atpNo, ptuNo}` | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run. | `setup-branch-numbering.e2e-spec.ts` (written, not run) | SET-5 |
| `pos-terminal.save` | `POST /workspace-data/pos-terminals` | `{mode, id?, ...draft, branchId}`; no `sequence*` or `series*` key | per save body, kept until the server answers | **No**: never resent automatically. The unique code, MIN and serial indexes stop a second create. A replay with the same key may answer 409 "This change is already syncing" instead of the stored answer (not yet checked live); the app then asks the user to check the list. | `setup-terminals.e2e-spec.ts` › write register (written, not run) | SET-6 |
| `user.create` | `POST /users` | `{email, name, fullname?, username?, position?, password, role, branchId?}` (the temporary password; an Admin has no branch) | per save, kept until the server answers | **No**: not yet proven; never resent automatically. The password is left out of the receipt hash, so a replay with the same key but a different password returns the first response and does not change the password. | `staff-accounts-idempotency.e2e-spec.ts` (written, not run) | SET-9 |
| `user.update` | `PATCH /users/{id}` | only the changed fields (edit, or deactivate with `isSuspended: true`); SET-10: `{allowedRoutes?, branchId?}` | one per intent, reused until the server answers | **No**: not yet proven; never resent automatically. | `staff-accounts-idempotency.e2e-spec.ts` and `staff-access.e2e-spec.ts` (written, not run) | SET-9, SET-10 |
| `document.retry`         | `POST /accounting/documents/{id}/retry` | `{}` | per tap on a failed version | **Yes**: same key returns the stored answer (`ready` or `pending`) and the document is not processed again (attempt count unchanged). Retrying a PDF that is already ready only re-checks it. | `document-archive-retry.e2e-spec.ts` › replay | INV-3 |
| `customer.save`          | `POST /workspace-data/customers` | `{mode, id?, ...draft}` (the loaded record with the edits) | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run yet; a lost answer is shown, and the next Save tap sends the same key. | `mobile-idempotency.e2e-spec.ts` › customer.save | SET-7 |
| `catalog.save`           | `POST /workspace-data/products-services` | `{mode, id?, ...draft}` (the loaded record with the edits; account mappings and the statutory classification left out, so they stay as saved) | per save, kept until the server answers | **No**: not resent automatically. The replay test is written but has not run yet; a lost answer is shown, and the next Save tap sends the same key. | `mobile-idempotency.e2e-spec.ts` › catalog.save | SET-8 |
| `catalog.save` quick-create (INV-11) | `POST /workspace-data/products-services` | `{mode: "create", quickCreate: true, type, name, unitPrice?, unit?, sku?}`: only the fields the user filled | per inline item, kept until the server answers | **No** (same operation as `catalog.save`, never resent automatically). A lost answer is shown; Save again sends the same key and body, and the server answers with the same item ID, so one item exists. Once an ID is answered nothing is sent again, even if the catalog refresh fails. | `inline-item-quick-create.e2e-spec.ts` (written, not run: no Docker here); `inline-item-quick-create.spec.ts` (unit, runs) | INV-11 |
| `invoice.create` (`salesInvoices.create`) | `POST /sales-invoice-official-receipt/invoices` | the draft-save body (`CreateSalesInvoiceSchema`), cash sale or (INV-7) charge sale (`salesType: credit` with its optional `dueDate` and `terms`), the server's business date from the preview | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically). Server: the same key and body return the stored posted invoice and no second invoice is made; a changed body with that key is a 409; a refusal frees the key. After a lost answer the app shows "Outcome unknown"; only the user's Try again resends, with the same key and the stored payload. | `invoice-create-idempotency.e2e-spec.ts` (written, not run: no Docker here); `orpc-idempotent-response.spec.ts` (unit, runs); charge sale: `invoice-charge-sale.e2e-spec.ts` (written, not run) | INV-6, INV-7 |
| `invoice.update` (`salesInvoices.update`) | `PATCH /sales-invoice-official-receipt/invoices/{id}` | the editor body plus `id` (eligible cash draft; see [`invoice-draft-edit.md`](invoice-draft-edit.md)) | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically). Server: the record keeps its ID; the same key and body return the stored answer; a changed body with that key is a 409; a refusal frees the key. After a lost answer the app shows "Outcome unknown"; only Try again resends, with the same key and payload. | `invoice-draft-edit.e2e-spec.ts` (written, not run: no Docker here) | INV-8 |
| `invoice.post` (`salesInvoices.post`) | `POST /sales-invoice-official-receipt/invoices/{id}/post` | `{}` (stored payload `{id}`) | the `operation_record` UUID, saved before dispatch | **No** (never resent automatically). Server: posting an already posted invoice returns it unchanged; with a key, a replay returns the stored answer and another invoice ID with that key is a 409. A failed post keeps the record and entries; the next Save & Post posts the same record. | `invoice-create-idempotency.e2e-spec.ts` › post (not run) | INV-6, INV-8 |
| `invoice.create`, historical (Save Historical Draft) | `POST /sales-invoice-official-receipt/invoices` | the draft-save body with `recordOrigin: "historical"`, the source facts, both confirmation flags `false` | the `operation_record` UUID, saved with the payload before dispatch | **No** (the `invoice.create` row and value; never resent automatically). Server: the record stays a draft with no number, payment or journal; the same key and body return the stored record and no second record is made; a changed body with that key is a 409. After a lost answer the app shows "Outcome unknown"; only the user's Try again resends, with the same key and payload. | `historical-invoice-capture.e2e-spec.ts` (written, not run: no Docker here) | INV-14 |
| post attempt on a historical draft (`salesInvoices.post`) | `POST /sales-invoice-official-receipt/invoices/{id}/post` | `{}` | **none**: one request per tap, never resent | Not a `WriteOperation` (see [`historical-records.md`](historical-records.md#posting)). The server's guard refuses an unconfirmed historical draft with a 400 and writes nothing; posting is keyed by the record ID and an already posted invoice is returned unchanged, so a repeated tap can't issue twice. | `historical-invoice-capture.e2e-spec.ts` › post refused (not run) | INV-14 |

| `credit.request` (`invoiceCredits.requestCreditMemo`) | `POST /invoice-credits` | `{requestId, salesInvoiceId, salesInvoiceLineId, memoKind, quantityReturned, returnAmount, returnReason, itemCondition, restock}`; no `outputVatAmount` (the server allocates VAT from the saved line) | the `operation_record` UUID, saved with the payload before dispatch; it is also the body's `requestId` | **Yes**: the same key and body return the same memo and one row exists; a changed body with that key is a 409, and with that `requestId` under a new key a 400 (the server's request hash), with no second row. A lost answer is resent once with the same key; a second loss shows "Outcome unknown", locks the form, and only Try again resends the stored payload. A refusal re-reads both histories. | `credit-request.e2e-spec.ts` (harness, 5 passed) | CRD-2 |
| `credit.approve` (`invoiceCredits.approveCreditMemo`) | `POST /invoice-credits/{id}/approve` | `{id, notes}` (the approval reason; the server keeps it in its audit entry) | per decision, kept while its outcome is unknown | **Yes**: the same key and body return the stored answer and approve once (one audit entry); a changed body with that key is a 409. A lost answer is resent once; a second loss shows unknown, and Try again sends the same decision. | `credit-approval.e2e-spec.ts` (harness, 3 passed) | CRD-3 |
| `credit.reject` (`invoiceCredits.rejectCreditMemo`) | `POST /invoice-credits/{id}/reject` | `{id, reason}` (stored on the memo; the reservation is released) | per decision, kept while its outcome is unknown | **Yes**: as `credit.approve`; a repeated rejection also changes nothing on the server. | `credit-approval.e2e-spec.ts` | CRD-3 |
| `credit.post` (`invoiceCredits.postCreditMemo`) | `POST /invoice-credits/{id}/post` | `{id}` | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically, AC2). Server: the same key returns the stored answer; a new key on a posted memo returns it unchanged; either way no second journal entry or adjustment document. After a lost answer the app re-reads the histories first: posted settles it; otherwise Try again re-reads and resends the same UUID and payload. | `credit-post.e2e-spec.ts` (harness, 4 passed) | CRD-4 |
| `credit.refundRequest` (`invoiceCredits.requestRefund`) | `POST /invoice-credits/refunds` | `{requestId, salesInvoiceId, linkedReturnRef, refundMethod, refundAmount, refundReason}`; no VAT (a memo's refund doesn't reverse VAT again) | the `operation_record` UUID, saved with the payload before dispatch; it is also the body's `requestId` | **Yes**: the same key and body give one refund; a changed body with that key is a 409. A lost answer is resent once; a second loss locks the form and Try again sends the stored payload. A refusal re-reads the histories and the cap. | `refund-request.e2e-spec.ts` (harness, 4 passed) | CRD-5 |
| `credit.refundApprove` (`invoiceCredits.approveRefund`) | `POST /invoice-credits/refunds/{id}/approve` | `{id, notes}` (the reason) | a new UUID per intent, kept while the outcome is unknown | **Yes**. The same key and body return the stored answer and approve once; a changed body is a 409. A lost answer is resent once with the same key; a second loss shows Try again, which sends the same key and body. | `refund-decision.e2e-spec.ts` (harness, 4 passed) | CRD-6 |
| `credit.refundReject` (`invoiceCredits.rejectRefund`) | `POST /invoice-credits/refunds/{id}/reject` | `{id, reason}` | a new UUID per intent, kept while the outcome is unknown | **Yes**, proven as approval is (the same key and body give the same rejected refund; a changed body is a 409). | `refund-decision.e2e-spec.ts` | CRD-6 |
| `credit.refundPost` (`invoiceCredits.postRefund`) | `POST /invoice-credits/refunds/{id}/post` | `{id}` | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically). Server: the same key returns the stored answer; a new key on a posted refund returns it unchanged; either way there is one refund, one reversal journal and one adjustment document. After a lost answer the app re-reads the refund history first: posted settles it; otherwise Try again re-reads and resends the same UUID and payload. | `refund-decision.e2e-spec.ts` | CRD-6 |
| `invoice.email` (`einvoiceFunctional.sendToBuyer`) | `POST /einvoice/send` | `{id}` | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically; a mail timeout is never resent). Server: one call records one attempt in `invoice_delivery_events` (pending, then its outcome); a sent answer is kept under the key, and a failed attempt (4xx) frees it. After a lost answer the app shows unknown and offers Check again, which re-reads `buyerDeliveryHistory`; a newer attempt settles it. Only after that finds nothing does Send again resend the same UUID and payload. | `buyer-email.e2e-spec.ts` (harness, 3 passed) | DLV-2 |
| `offline.sync` (`POST /offline/sync`) | `POST /offline/sync` | `{companyId, mutationId, kind: "sales-draft", createdAt, offlineReference, payload}`: the `offline_draft` row's original UUID, capture instant, OFF reference and stored payload, unchanged | the draft's UUID (`mutationId`) | **Yes**. The server keeps a receipt per operation: the same operation sent again, or twice at once, gives one server draft and the same answer; a changed payload under the same `mutationId` is a 409. A lost answer is resent once; a draft left `unconfirmed` is sent again, unchanged, on the next sync. A workspace rejection leaves the draft waiting; no connection leaves it waiting and stops the run. | `offline-sync-replay.e2e-spec.ts` (harness, 5 passed) | OFF-3 |
| `downtime.paperRecord` (`einvoiceFunctional.recordDowntimePaperInvoice`) | `POST /einvoice/downtime-paper-invoices` | `{bookletSerial, issuedDate or issuedAt, deviceId?, customerName?, customerTin?, details?, vatable?, vat?, exempt?, zeroRated?, total?}`; exactly one of `issuedDate` (date-only) and `issuedAt` (the printed time as UTC) | the `operation_record` UUID, saved with the payload before dispatch | **Yes**: the same key and body return the same record and one row exists; a changed body with that key is a 409 and the record is unchanged. Under a new key the server's facts hash returns the kept record for identical facts and 409 for changed facts or a legacy serial. A lost answer is resent once with the same key; a second loss locks the form and Try again sends the stored payload. | `downtime-paper-record.e2e-spec.ts` (harness, 4 passed) | OFF-8 |
| `collection.record` (`payments.create`) | `POST /payments` | `{salesInvoiceId, tenderType, amountTendered, amountApplied, withholdingApplied?, referenceNo?}` as decimal strings; no received date, receiver or receipt number (the server sets them) | the `operation_record` UUID, saved with the payload before dispatch | **Yes**: the same key and body give one payment and the same answer; a changed body with that key is a 409. A lost answer is resent once. A second loss locks the form, and the unanswered record keeps it locked on reopening, until Try again sends the stored payload. | `collection-record.e2e-spec.ts` (harness, 5 passed) | COL-1 |
| buyer link (`einvoiceFunctional.createBuyerLink`) | `POST /einvoice/buyer-link` | `{id}` | **none**: no `Idempotency-Key`, one request per tap, never resent | **No, by design.** A keyed receipt would store the answer, and with it the bearer token, in plain text (`gam_page_collections`), while `buyer_invoice_links` keeps only `token_hash` (P14). Each creation is a new 7-day link; an earlier one stays valid until it expires. After a lost answer the app says no link was confirmed; the next tap makes a new link. | `buyer-link.e2e-spec.ts` (two creations, two links; no receipt holds the token) | DLV-1 |
| invoice audit history download (not a `WriteOperation`) | `POST /invoice-audit/{id}` | none | **none**: no `Idempotency-Key`, one request per tap | **No**: never resent automatically. It only reads and exports the audit history as JSON; a key would make the backend keep the whole export as a receipt. Refused on the device while writes are paused (WSP-4). | `invoice_data_download_test.dart` | INV-15 |
| account registration (`RegistrationController`) | `POST /registration` | `{name, email, password}` | **none**: one request per tap, never resent | **No.** Not a `WriteOperation`: there is no signed-in user, and the server's `IdempotencyInterceptor` keeps receipts per user and company only. A second submit is ignored while one runs. After a lost answer the app says the account was not confirmed and offers sign-in; a new tap for an existing email gets 409. Once the account is created, a failed sign-in never leads back to registration. | `test/registration_test.dart` (client); `registration.spec.ts` (server, duplicate email) | ACC-4 |
| `account.updateProfile` (`users.update`) | `PATCH /users/{id}`, the signed-in user's own ID | only the changed self fields, or `{image}` | per intent, kept until the server answers | **No**: not resent automatically. e2e: pending: backend spec not written (handed off). A lost answer is shown, and the next Save tap sends the same key. | pending: backend spec not written (handed off) | ACC-6 |
| `account.setSignature` (`users.setEsign`) | `POST /users/{id}/esign`, the signed-in user's own ID | `{esign}`: the uploaded file's URL, or `null` to remove | per intent, kept until the server answers | **No**: not resent automatically. | pending: backend spec not written (handed off) | ACC-6 |
| `account.uploadImage` | `POST /upload/single?folder=profile` or `signatures` | multipart, the one `file` part | a new key for every upload | **No**, and a key is never reused: the receipt's request hash does not cover a multipart body, so a reused key could answer with another file's URL. A lost answer leaves at most an unused file; Save uploads again. | pending: backend spec not written (handed off) | ACC-6 |
| `applicant.save` (`applicantOnboarding.save`) | `PUT /onboarding/application` | `{version, details}` (every key the server sent, with the form's values trimmed) | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically). An applicant has no company, so the server's `IdempotencyInterceptor` keeps no receipt; the `version` stops a second save (409). After a lost answer the app re-reads the application: the saved details settle it, another version locks the form, the same version offers Try again with the same UUID and payload. | none (no receipt to prove; version rule: `applicant-onboarding-policy.spec.ts`) | ACC-9 |
| `applicant.uploadDocument` | `POST /onboarding/application/documents` | multipart `file`, `kind`, `version`; the record keeps `{version, kind, name, size, mimeType}`, never the bytes | the `operation_record` UUID | **No**, as `applicant.save`. A re-read that shows the new file settles it; Try again sends the same file (held in memory) with the same UUID. | none | ACC-9 |
| `applicant.removeDocument` | `DELETE /onboarding/application/documents/{id}` | `{version}` | the `operation_record` UUID | **No**, as `applicant.save`. A re-read without the file settles it. | none | ACC-9 |
| `series.footerSave` | `PATCH /workspace-data/document-series` | `{id, looseLeafPermitNo, looseLeafPermitIssuedAt, looseLeafPermitValidUntil}`: only the loose-leaf permit of one company series; no number is sent | per save, kept until the server answers or the fields change | **No**: not resent automatically. No replay test has run for this route; a lost answer is shown, and the next Save tap sends the same key. | none yet | SET-13 |
| `series.create` | `POST /workspace-data/document-series` | `{documentType, documentTitle, startNo, nextNo, endNo, prefix, isPrimary: true}` and, only when entered, `looseLeafPermitNo`, `looseLeafPermitIssuedAt`, `looseLeafPermitValidUntil`, `ptuNo`, `dateIssued` (the web's inline "Save invoice numbering" on Invoice Setup) | per save, kept until the server answers or the fields change | **No**: not resent automatically. No replay test has run for this route; a lost answer is shown, and the next Save tap sends the same key. A 409 or an answer without the series is checked with a fresh `resolve-document-series` read, as the web does. | none yet | SET-18 |
| `tax.preset` | `POST /setup/initialize-records` | `{module: "tax"}` | per intent, kept until the server answers | **No**: not resent automatically. The server only adds missing codes (`ON CONFLICT DO NOTHING`), so a second apply changes nothing, but no replay test has run. Once the server answered, the app never sends it again for that intent: "Retry saved records" only re-reads the codes. | none yet (`setup-presets.spec.ts` covers the preset, not a replay) | SET-14 |
| `tax.delete` | `DELETE /setup/records/tax/{id}` | none | per confirmed delete, kept until the server answers | **No**: not resent automatically. A replay after success would answer 404 ("Record not found"), never delete another row. | none yet | SET-16 |
| `user.update`, reactivation | `PATCH /users/{id}` | `{isSuspended: false}` | per confirmed tap, kept until the server answers | **No** (the `user.update` row): never resent automatically. | `staff-accounts-idempotency.e2e-spec.ts` (written, not run) | SET-15 |
| `applicant.submit` | `POST /onboarding/application/submit` | `{version, consent: true}` | the `operation_record` UUID | **No**, as `applicant.save`. A lost answer re-reads the status first: `submitted` settles it; only the user's Try again resends the same UUID and payload. | none | ACC-9 |
| `support.open` (support tickets) | `POST /support-tickets` | `{subject, body}`, trimmed (at most 160 and 4000 characters) | the `operation_record` UUID, saved with the payload before dispatch | **No** (never resent automatically). The server also folds an identical open ticket by the same user into the first, but no harness spec proves the key. A lost answer re-reads the list: the user's own open ticket with that subject and description settles it; only Try again resends the same UUID and payload. | none | SUP-1 |
| `support.acknowledge` | `PATCH /support-tickets/{id}/acknowledge` | none; the record keeps `{id}` | the `operation_record` UUID | **No**, as `support.open`. A re-read that shows the ticket acknowledged settles it. | none | SUP-1 |
| `support.resolve` | `PATCH /support-tickets/{id}/resolve` | none; the record keeps `{id}` | the `operation_record` UUID | **No**, as `support.open`. A re-read that shows the ticket resolved settles it. | none | SUP-1 |
| `notice.acknowledge` (service notices) | `POST /service-notices/{id}/acknowledge` | none; the record keeps `{id}` | the `operation_record` UUID | **No** here. The server keeps one receipt per user and notice, but no harness spec proves the key. A re-read that shows the notice acknowledged settles it; only Try again resends. | none | SUP-2 |
| taxpayer data export (not a `WriteOperation`) | `POST /taxpayer-export` or `?mode=records` | none | **none**: no `Idempotency-Key`, one request per tap | **No**: never resent automatically. It exports and audits; a key would make the backend keep the whole export as a receipt. The bytes are checked against `X-Export-Sha256` before they are shared. Refused on the device while writes are paused (WSP-4). | `taxpayer_export_test.dart` | SET-17 |
| account deletion request | `POST /account-deletion-requests` (built in ACC-5B) | `{email, password}` | **none**: no `Idempotency-Key`, one request per confirmed tap, never resent | **No, by design.** A keyed receipt stores a hash of the whole request, here with the current password in it. A replay after success has no session left to run in. After a lost answer the app says it was not confirmed and removes nothing. Not a `WriteOperation`; see [`account-deletion.md`](account-deletion.md). | none (no replay to prove) | ACC-5 |

### Account security writes (ACC-7)

None is a `WriteOperation`: one request per tap, no `Idempotency-Key`, never
resent. A lost answer is shown as unconfirmed and the session and two-factor
state are read again.

| Operation | Endpoint | Body | Replay-safe | Proof (e2e) |
| --- | --- | --- | --- | --- |
| `users.resetPassword` (voluntary change) | `POST /users/{id}/reset-password` | `{id, currentPassword, newPassword, clearMustChangePassword: true, reason, initiatedBy?}` | **No.** A replay with the old password is refused after the first took effect. No key on purpose: the backend's receipt would store an unsalted SHA-256 of the body, which holds both passwords (`gam_page_collections`). | pending: backend spec not written (handed off) |
| send code | `POST /auth/two-factor/send-otp` | `{purpose: "enable", trustDevice: true}` or `{purpose: "disable"}` | **No**: each call emails a new code. | pending: backend spec not written (handed off) |
| verify code (turns two-factor on) | `POST /auth/two-factor/verify-otp` | `{code}` | **No**: a code is used once. | pending: backend spec not written (handed off) |
| turn two-factor off | `POST /auth/two-factor/disable` | `{password}` | **No**: it replaces the session. | pending: backend spec not written (handed off) |

The `/auth` routes are served by Better Auth, which ignores `Idempotency-Key`.
| password reset request (`users.requestForgotPassword`) | `POST /users/forgot-password/request` | `{email}` | **none**: before sign-in, so the server has no user to keep a receipt for | **No**: never resent automatically. Each accepted request replaces the earlier link and counts against the server's rate limit. | `apps/backend/src/modules/v1/users/users-security.spec.ts` (limits); app: `password_recovery_test.dart` | ACC-3 |
| password reset completion (`users.completeForgotPassword`) | `POST /users/forgot-password/reset` | `{email, token, newPassword}`; never stored | **none** (as above) | **No**: never resent automatically. The token works once. After a lost answer the app says the password may already have changed. | app: `password_recovery_test.dart` | ACC-3 |

## oRPC routes (INV-6)

Does the global `IdempotencyInterceptor` apply to the oRPC invoice routes
(`salesInvoices.create`, `salesInvoices.post`)? **Partly, before INV-6.** It ran
and reserved the key, so a second request with the same key never reached the
route and a changed body got 409. But an oRPC route sends its own answer inside
`@orpc/nest`'s route interceptor, so the global interceptor saw `undefined`:

- the receipt stored no answer, so a replay got 409 "This change is already
  syncing. Retry it." forever instead of the stored answer;
- an oRPC refusal (400, 403, 404) is sent as a response, not thrown, so its key
  was never freed.

INV-6 fixes this narrowly (`apps/backend/src/common/interceptors/orpc-idempotent-response.ts`):
the interceptor marks a request that carries a valid key, and oRPC's
send-response hook (`sendResponseInterceptors` in `common/orpc/orpc.module.ts`)
copies the status and body onto that request only. The receipt stores the body;
a status of 400 or more frees the key. A request **without** the header is not
marked and not touched, so it behaves exactly as before (SYNC-2 diff empty).

This also repairs the SET-7 `customer.save` and SET-8 `catalog.save` rows, which
are oRPC routes on `mobile-app`: their replays now get the stored answer.

## Passwords and receipts (SET-9)

Since SET-9, the backend's `IdempotencyInterceptor` leaves password fields
(`password`, `newPassword`, `currentPassword`, `temporaryPassword` and
similar, at any depth) out of the hash it stores for every route, so no
receipt holds anything derived from a password. The auth, forgot-password,
reset-password and buyer routes never get a receipt, even when an
`Idempotency-Key` is sent. The app also leaves the temporary password out of
the staff form's cached intent and clears the field after a save.

## Reads that lead to a write

The invoice customer and item pickers (INV-4, `/invoices/new`) only read
`GET /workspace-data/customers` and `GET /workspace-data/products-services`.
They send no write, so there is no row for them here (see
[`invoice-pickers.md`](invoice-pickers.md)).

## INV-9 adds no write

INV-9 (tax, discount and CWT review in the invoice editor) adds no row and no
`WriteOperation`. The server preview it reads (`salesInvoices.previewTotals`, `POST /sales-invoice-official-receipt/totals-preview`)
is not a write: it saves nothing and takes no `Idempotency-Key`. The tax, discount
and CWT entries only change what the existing INV-6 `invoice.create` body carries,
which stays not replay-safe. See [`invoice-tax-review.md`](invoice-tax-review.md).

## INV-10 adds no write

INV-10 (statutory benefit in the invoice editor) adds no row and no
`WriteOperation`. The beneficiary and verification ride on the preview, which
is not a write, and on the existing INV-6 `invoice.create` body, which stays not
replay-safe. See [`invoice-statutory-benefit.md`](invoice-statutory-benefit.md).

## Adding a row

A later write ticket adds:

1. its operation to `WriteOperation` (with `replaySafe`);
2. a row here;
3. a replay test in a new e2e spec file (AGENTS.md keeps existing test files
   unmodified; INV-5 and INV-6 use their own files);
4. its mutation to `apps/backend/test/setup-read-only.e2e-spec.ts` (or that
   ticket's read-only spec), proving a read-only workspace is refused (G08).

Leave `replaySafe` false until the replay test passes.
