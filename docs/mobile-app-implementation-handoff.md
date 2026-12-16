# Quanby mobile implementation handoff

Prepared for the mobile, backend, product and QA teams on December 5, 2026. Source baseline: `48692f39` on `electronic-invoicing`.

Build a mobile client for the existing Quanby E-Invoicing system. Reuse the authoritative backend, contracts, calculation rules, numbering and document archive. Implement mobile navigation, forms, local draft storage and device integrations around those services. A second mobile accounting engine or independently issued invoice series would create inconsistent records.

**Status labels:** Existing means observed in the current repository; Mobile requirement means work the mobile team must implement; Backend gap means a contract or service decision must be completed before that mobile feature ships. This document describes the current product boundary, not regulatory registration or acceptance of a new mobile application.

## 1. Product scope and navigation

Existing primary navigation is Dashboard, Invoice, Credit Memo and the expandable Setup group. Setup contains Company Profile, Invoice Setup, Tax Settings, Branch & Numbering, Terminals, Customers, Products and Services, and User Management. Account and company/branch selection remain available from the workspace shell. Supporting downtime and offline pages are available through search and their related actions.

**Mobile requirement:** use Dashboard, Invoices, Credit Memos and More as a compact main navigation. Put the same eight setup destinations under **More → Setup**. Put Offline Queue, Downtime Records, Reconciliation, Downtime Report and Account under More or contextual links. This is a proposed mobile arrangement; it must preserve the existing permissions and workflows.

| Module | Mobile screens to deliver |
| --- | --- |
| Access | Sign in, requested second factor, registration, password recovery, required password change, session recovery |
| Workspace | Company selector, branch selector, reporting context, current permissions |
| Dashboard | Financial overview, filters, matching invoices, CSV export |
| Invoices | Register, create/edit draft, customer picker, item picker, benefit review, OCR review, detail |
| Documents and delivery | Saved PDF versions, document preparation status, authenticated QR scan, buyer link, email history, public buyer view |
| Collections, subject to backend scope | Proposed collection/history/receipt screens after a collection API is exposed; internal cash-sale settlement already exists |
| Credit Memo | Source invoice, request, approval/rejection, posting, issued memo PDF, linked refund records |
| Setup | All eight destinations listed above |
| Offline and downtime | Prepare device, local draft queue, sync results, paper register, official-number history, reconciliation and report |
| Account | Profile, password/security actions, sign out and pending local-work handling |

Do not recreate retired procurement, purchasing, payroll, general-ledger workspaces, tax-return filing, subscription billing or platform operations merely because old contracts or database tables remain. Their presence is not an active mobile product requirement. Platform/client lifecycle controls require a separately approved administrator scope.

Sources: [active route catalog](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/app-routes.ts), [sidebar definitions](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/web/core/components/sidebar/invoice-navigation.ts).

## 2. Access model

| Actor | Company and branch scope | Mobile policy |
| --- | --- | --- |
| Ordinary business administrator | Home company; permitted active branches | Show granted setup and operational pages. Issuance still requires a concrete branch and server-confirmed write authority. |
| Accounting-firm administrator | Home company and directly managed active business clients | Select the seller first, then its branch. A client selection does not grant ownership, deletion or platform permissions. |
| Staff/accountant | Home company and assigned active branch | No client-company switch. Render only granted pages and allowed actions. Assignment changes can invalidate sessions. |
| Read-only workspace user | Authorized workspace records | Permit authorized reads; hide or disable mutations, uploads and preparation retries according to endpoint policy. |
| Explicit platform administrator | Server-authorized companies only | Platform authority requires the backend allowlist. A role label alone must never unlock it. Keep lifecycle tools out of ordinary staff navigation. |
| Public buyer-link holder | One invoice bound to an unexpired token | No workspace, customer directory or staff actions. This is separate from authenticated staff QR access. |

Use the backend's effective workspace identity, page grants, read-only flag and action authority. Do not hardcode permissions from the displayed role name. Page visibility is not permission to post, change a series or manage users. The backend must recheck access on every protected operation.

Sources: [workspace policy](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/invoicing-client-branches.md), [fresh actor guard](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/common/security/fresh-actor.guard.ts), [route access](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/web/core/lib/route-access.ts).

## 3. Rules shared by every screen

| ID | Required policy |
| --- | --- |
| P01 Identity | Resolve a live session, effective user, company and branch before enabling protected work. A timeout is a retryable failure, not proof of sign-out or permission denial. |
| P02 Workspace | Company selection belongs to the server session. Branch selection belongs to the client workspace. Send `x-workspace-user-id`, `x-workspace-company-id` and validated `x-workspace-branch-id` (branch ID or `all`). These bind the request to its original context; user-supplied headers or IDs never grant access. |
| P03 Switching | Cancel in-flight screen work, close unsaved forms and clear the prior workspace's visible records and PDFs. Namespace caches and drafts by environment, user, company and branch. Never relabel old drafts as belonging to the new workspace. |
| P04 Reporting | All branches is a reporting context. It cannot issue an invoice. Default administrators to the sole active branch or unique head office when no valid preference exists; preserve an explicit All branches choice. Staff use their assigned branch. |
| P05 Money | Preserve decimal money strings, exact cents and original precision. Keep invoice numbers as strings with leading zeros. Do not calculate authoritative VAT, totals or remaining credit using binary floating-point arithmetic. |
| P06 Dates | Business issue/collection dates and UTC instants are different fields. Use Asia/Manila for business display. The server controls electronic issuance day; device time is offline capture provenance. |
| P07 Numbering | The server allocates official numbers and enforces ranges, locks and collisions. A displayed next number is informational. Never increment it locally or reuse a failed request's apparent number. |
| P08 Unknown outcome | Disable duplicate submission. If a write loses its response, keep the entered values and returned record ID, refresh authoritative records, and reconcile before retrying. Do not silently create a new offline operation from an attempted online write. |
| P09 Idempotency | Persist supported request/operation UUIDs and their exact payloads before dispatch. Retry the same intent with the same key. A changed payload is a different intent. Do not assume an endpoint has a replay contract unless documented. |
| P10 Issued records | Preserve issued invoice identity, amounts, line tax facts and archived bytes. Corrections use the supported adjustment workflow; current setup or catalog changes must not rewrite historical facts. |
| P11 Freshness | Loading, refreshing, empty, denied, failed, offline and unconfirmed are separate states. Block financial mutations while required authority or histories are pending or failed. Preserve verified navigation only where it grants no mutation. |
| P12 Offline | Only explicitly prepared, supported draft work may run offline. Collections, credits, refunds, master-data changes, buyer delivery and archive reads must not become an automatic offline mutation queue. |
| P13 Documents | Use the backend's captured PDF and version history. A pending PDF is different from failed invoice posting. Retrying PDF preparation must not repeat the financial transaction. |
| P14 Secrets and sharing | Keep credentials, buyer tokens and PDF URLs out of logs, analytics and crash reports. Use approved OS-protected credential/key storage. Restrict QR/deep-link destinations to configured application routes and hosts. |
| P15 Audit and gates | Use authenticated actor identity on the server, reasons and durable evidence for sensitive actions. Respect disabled features even if a contract or legacy button exists. Mobile cannot open a BIR, official offline number or financial paper-replacement gate. |

## 4. End-to-end flows

### F1 Sign in and enter a workspace

1. Open the app and check the session online. Recover from a temporary failure without deleting local drafts.
2. Sign in with email/password. Complete a second factor only when requested by the backend. Route required password changes before protected work.
3. Load authorized company choices and effective permissions. For a firm administrator, select the seller; ordinary staff remain in their home company.
4. Resolve the branch default or saved preference. Show the company and branch throughout the app.
5. Load setup readiness. Incomplete setup takes an authorized administrator to the required step; staff receive a meaningful blocked state.
6. Open the permitted destination. On access loss, remove that workspace's visible data and require a fresh authorized context.

### F2 Configure a seller

The existing onboarding steps are **Company → Tax → Invoice Template**. Each supports its existing save/continue or Skip for now behavior. Onboarding finished, skipped steps and operational readiness are different states. Skipping a step does not make the seller ready to issue.

After onboarding, complete the applicable Branch & Numbering, Terminals, Customers and Products/Services settings through Setup, then review the canonical Invoice Setup page and operational readiness before issuing.

These are logical dependencies, not permission to manufacture missing tax registration, permits or numbering. The current onboarding context must determine required versus optional steps. Reopening setup must read saved configuration without creating companies, resetting counters or overwriting another company's draft.

### F3 Create an online invoice

Invoice register → concrete workspace branch → buyer → document type and sales type → lines/prices/tax → optional verified statutory benefit/CWT → totals and draft preview → create/save → server posting → confirmed result and saved document.

Since 2026-12-17 the web saves a new invoice as a draft with no number and posting gives the number; the mobile app still creates and posts in one step. The mobile UI offers Create & Post Invoice and its ordinary new-create path expects the backend to return a posted result. The separate post operation handles applicable saved-draft edits/recovery. If an older server returns a saved but unposted draft, reopen that exact ID in Save & Post mode rather than creating a second invoice. Cash sales follow the server's paid-sale path; charge sales remain unpaid until a collection. Never infer success from an optimistic preview or a number alone.

### F4 Collect a charge invoice

**Backend gap / proposed additional screen:** the payment contract and internal settlement service exist, but the current PaymentsModule exposes no controller and the invoice screen has no standalone collection action. Do not promise a mobile-ready `/payments` endpoint or collection screen. Backend/product approval and a mounted, authorized, retry-safe API are prerequisites for this flow.

Issued charge invoice → fresh outstanding amount and payment history → received date/tender/reference/amount and any separately applied withholding → confirm → server payment result → updated balance → saved collection document.

Withholding can settle part of a charge but is not cash received or refundable tender. A document preparation delay does not justify repeating the payment. A refund record does not call a payment provider or transfer money automatically.

### F5 Credit and refund

Issued invoice → source line → quantity return or price reduction → reason and remaining cap → request → approve or reject → post → separately numbered credit memo/PDF → optional linked refund request → approve/reject → post refund record.

The credit changes the sale; the refund settles returned tender. Do not reverse sales or VAT again for the linked refund. Current permissions do not require the approver to be a different person. CWT-only correction memos are not implemented by this sales-credit flow.

### F6 Offline draft and reconnection

Prepare the device online for one user/company/branch → capture a local draft → persist its operation UUID and OFF reference → show Draft, not issued → regain connectivity and authenticate original user → sync exact original operation → server acknowledgement maps the draft to a record/serial → review/post online.

An accepted offline sync remains a draft and does not record a payment. Reconnection order cannot renumber invoices already allocated elsewhere. A timeout stays unconfirmed until replay/reconciliation resolves it.

### F7 Paper downtime and document delivery

For paper downtime: record the authorized paper original's serial/date/buyer/tax facts → retain a report-only record → offer an authenticated source-record PDF copy → review reconciliation/report. Do not mint a replacement electronic sale or payment.

For an eligible issued electronic invoice: open retained PDF → create an optional expiring buyer link or email through the existing service → display the recorded delivery outcome. Printed authenticated QR and public buyer link are different access paths.

Sources: [invoice contract](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.contract.ts), [offline numbering](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/offline-invoice-numbering.md), [paper recovery](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/paper-invoice-recovery-policy.md).

## 5. Screen specifications and policies

The screen IDs below are proposed mobile work items mapped to existing web pages or dialogs. All actions are online unless a screen explicitly permits local draft work. Common rules P01–P15 apply in addition to each screen's policies.

### M01 Sign in and second factor

**Build:** email, password, explicit remembered sign-in, password visibility, sign-in state, requested OTP/second-factor challenge, retry and recovery links. Mirror the server's challenge result rather than assuming every account needs OTP.

**Policies:** use the existing session service; do not invent a JWT or store a password for offline sign-in. Respect lock, suspension, forced password change, rate limits and challenge expiry. Do not convert connectivity errors into invalid-password messages. Existing passwords can still authenticate even when they do not meet the policy for new passwords. The backend has six-digit email OTP support, but the inspected web login hook returns on `twoFactorRedirect` without a dedicated login OTP completion screen. Completing challenged native login is an unresolved acceptance requirement, not finished web behavior to copy.

**Acceptance:** failed authentication does not enter the workspace; interrupted authentication does not erase offline work; completing a challenge resumes the intended authorized destination.

**Integration:** Better Auth under `/api/v1/auth/*`. Native credential/session transport is a release-blocking backend integration decision; see section 7.

### M02 Registration and password recovery

**Build:** registration name/email/password/confirmation, reset request, reset-link handling and required first-sign-in password change as distinct screens. Registration uses application `POST /registration`, then explicit sign-in; an account-created/sign-in-failed result goes to login rather than repeating registration. Password recovery uses `users.requestForgotPassword` and `users.completeForgotPassword`; required change uses `users.resetPassword`. Generic Better Auth sign-up/change/reset routes are intentionally disabled.

**Policies:** new passwords use the shared 12–128 character policy, required character classes, common-password rejection and server breach/history checks. Recovery tokens are one-use and expire after 15 minutes under current service policy. Validate them through the backend; never trust a deep-link query as proof of authority. Registration must not grant arbitrary company/client access. Configure native return URLs explicitly rather than accepting any redirect destination.

**Acceptance:** expired/reused reset links fail clearly; required-password-change accounts cannot bypass into invoicing; native links cannot reset another account by changing an ID.

### M03 Account, security and sign out

**Web:** `/account` and existing auth/security actions.

**Build:** own profile, avatar, own signature upload/removal, password change, email OTP 2FA enable/disable, session status and sign out. Own signature updates require owner authority and owned-upload evidence; administrator access is not permission to sign for another person. Use `users.get/update/getEsign/setEsign/resetPassword` and the existing upload service. Distinguish a temporary server failure from an expired/revoked session.

**Policies:** ordinary profile updates must not revoke sessions as though a password changed. Real security changes retain server revocation behavior. Before deleting unsynced local work, show its count and consequences and require explicit acknowledgement. Remove workspace data from view on sign-out; preserve or remove queued work only through the approved local-data policy.

**Acceptance:** the next user cannot see the previous user's cached clients, invoice PDFs or drafts; an interrupted sign-out does not report that unsynced work reached the server.

### M04 Company and branch workspace

**Build:** authorized seller directory, invoice counts, company switch, branch selector and persistent context banner. All branches must be visibly labelled as reporting.

**Policies:** apply the access matrix in section 2. Branch selection is inherited by invoice creation; do not add a second independent issuing-branch field. Close pending forms on a context change and discard stale responses. Keep saved records and local drafts bound to their original workspace.

**Acceptance:** a firm administrator can switch only within the authorized portfolio; staff remain in their assigned branch; an All branches context cannot issue; an old response cannot populate a new company screen.

**Integration:** `GET /client-workspaces`, `POST /client-workspaces/switch`, `GET /branch-workspaces`, and validated branch context on subsequent requests, beneath the versioned API prefix.

### M05 Dashboard and invoice report

**Web:** `/dashboard`.

**Build:** totals, counts, date/branch/status/delivery/search filters, matching invoice preview and CSV export.

**Policies:** use server report totals, not the visible list's sum. Issued financial admission needs confirmed posting evidence; drafts, void/cancelled and historical imports must not inflate sales. Net invoiced is original less financial credits. Tender refunds are separate and must not subtract the same credit twice. SMTP accepted is not proof of inbox delivery. Periods are 1–366 real calendar days; preview is bounded at 100 rows; export is capped at 10,000 and must request a narrower range rather than silently truncate.

**Acceptance:** filters match across totals, preview and export; no authorized live report means no stale financial fallback.

### M06 Invoice register and search

**Web:** `/accounting/sales-invoice`.

**Build:** search, supported status/date/source filters, invoice number, date, buyer, branch, saved total, balance and row actions. Include new invoice, preview/detail, supported draft editing, QR scanning and sharing through their existing policies. The present register has no collection action; M12 is a separate API prerequisite.

**Policies:** preserve source distinctions: system-issued electronic, draft, historical import and paper source. A visible record is not automatically eligible for posting, credit, collection or buyer distribution. Load the selected record with fresh workspace scope before showing actions. Legacy route names containing Official Receipt do not change the primary invoice's meaning.

**Acceptance:** draft/historical/manual records do not expose issued-electronic-only actions; selecting a record from another branch is denied by the server.

### M07 Create and edit an invoice

**Build:** read-only issuing workspace, document title/type, cash or charge sale, buyer identity/TIN/address, line description/unit/quantity/unit price, allowed tax and price basis, ordinary discount, applicable CWT, due date/terms where allowed, notes and live preview. Support a permitted catalog line or free-text line without silently creating a master record.

**Policies:** load the matching company/template/tax setup before creation. Do not show another seller's branding while loading. Validate real entered lines, positive/allowed quantities and amounts, supported rates/classifications, customer credit eligibility and totals through existing schemas. New electronic issue date and official number are server-controlled. Edit only eligible drafts and preserve their allocated identity. Posted records require supported adjustments.

**Acceptance:** cash and charge flows produce the same server results as web; post failure preserves the created record ID; double taps and response loss cannot create a replacement intent silently.

### M08 Customer and item pickers

**Build:** searchable active company-scoped customers and sellable catalog items, protected walk-in choice, clear selection, permitted free text and authorized inline item creation.

**Policies:** changing the typed buyer name must not leave a hidden previous customer ID. Scan/OCR matching must not guess a different entity. A successful inline item save followed by a failed catalog refresh must not create a duplicate item on retry. An archived or inactive master record cannot silently become newly sellable.

**Acceptance:** IDs, displayed names and submitted buyer/item facts remain consistent after typing, scanning, clearing, changing a company and reloading a catalog.

### M09 Benefits, tax and CWT review

**Build:** company registration-aware tax selections, calculated VAT/Non-VAT split, beneficiary type/ID, item eligibility and verification fields, ordinary-versus-statutory discount decision and recorded CWT.

**Policies:** use the shared calculation and statutory-benefit contract. Do not treat zero VAT as evidence of exemption, or apply every discount programme as a universal 20%. Reverification is required after relevant beneficiary/date/financial changes. Existing invoices retain recorded tax facts. CWT reduces collectible amount without reducing sales or output VAT and is not refundable cash. The current page does not implement CWT-only correction credit memos.

**Acceptance:** verified VAT, Non-VAT, mixed/exempt/zero-rated, promotion, statutory-benefit and CWT fixtures match backend amounts in exact cents. An unverified eligibility decision blocks the applicable benefit rather than inventing proof.

### M10 Camera/OCR import review

**Build:** JPEG, PNG, TIFF or single-page PDF up to 5 MB; HEIC needs JPEG capture/export. Implement capture/upload, progress/failure, recognized fields/lines, confidence/missing-field cues and replacement confirmation. Current automatic apply is limited to an empty editor with strong extraction: at least 85 confidence, required number/customer/total and usable line amounts, with no ambiguity/handwriting warning. Other results require review.

**Policies:** OCR proposes draft data; it does not issue an invoice, authenticate a government ID or establish tax eligibility. Preserve unrecognized current fields and require review of buyer, tax, dates and lines. A late scan result must not overwrite a closed/replaced form or another workspace. Use actual endpoint MIME/size limits rather than new mobile-only assumptions.

**Acceptance:** cancel, denied camera access, unreadable image, upload failure and stale completion preserve the user's current draft.

**Integration:** current ticket protocol uses `POST /ocr/uploads`, supported ticket upload or `/{uploadId}/parts/{index}`, then `/{uploadId}/process`; abandon with DELETE `/{uploadId}`. Preserve the ticket's hash, size, expiry and cancellation rules instead of inventing a multipart upload format.

### M11 Invoice detail and saved documents

**Build:** saved invoice facts, payment/credit context, document status, original and subsequent saved versions, full-screen A4 PDF view, download/share/print and authorized preparation retry.

**Policies:** use captured source facts and retained PDF bytes. Never recreate an issued invoice using today's profile/catalog. Distinguish draft/current legacy preview from an archived issued copy. Show pending preparation separately from financial success. Read-only users may retrieve authorized copies; explicit retry needs write authority. A denied archive must not fall back to a local reconstruction.

**Acceptance:** mobile and web retrieve the same version/bytes; preparation retry creates no second sale/payment; long invoices retain every line and paginate.

### M12 Collection and payment history

**Status:** proposed mobile module requiring backend work. Existing internal cash-sale settlement does not expose a general collection API or screen. The following requirements apply only after that scope/API is delivered.

**Build:** selected issued invoice, fresh balance, received date, tender, amount tendered/applied, separately applied withholding, reference/bank fields, confirmation, recorded payment and its saved receipt.

**Policies:** apply the backend's allowed tenders and amount rules. Cash received, change, applied amount and withholding are different facts. Do not infer payment from an invoice marked cash, a paper register record, a scan or CWT alone. Do not queue collections offline. A pending receipt PDF must not trigger another payment.

**Acceptance:** partial collection retains the original invoice; each payment's receipt preserves its own date, amount and remaining balance. Retry uncertainty is reconciled before another collection is sent.

### M13 Delivery, buyer links and QR scan

**Build:** share eligible issued invoice, create buyer link, send through existing SMTP, delivery attempts, copy/share link, QR scan and authenticated scan result.

**Policies:** link creation and email are separate operations. Buyer links do not expire (owner, 2026-12-17); links made before that keep their seven days. Display pending, failed, unknown and SMTP accepted distinctly. The printed QR opens an authenticated invoice lookup; an optional buyer link is a separate bearer token. Restrict scanned hosts/routes and validate server access before opening staff invoice details.

**Acceptance:** an expired/foreign token reveals no invoice; a scan cannot grant another company's access; a mail timeout is not labelled delivered or automatically resent as a new intent.

### M14 Credit memo source and request

**Web:** `/accounting/credit-memo` and its request dialog.

**Build:** eligible issued invoice picker, original line, remaining quantity/value/VAT, quantity return or price reduction, reason, condition and eligible restock choice.

**Policies:** require a fresh authorized source and both credit/refund histories. Reserve pending/approved credit against remaining values. Price reduction has zero returned quantity and no restock. VAT follows saved original allocation. CWT-only corrections are explicitly unsupported; do not represent withheld tax as a sales price reduction. Persist the request UUID and exact payload before dispatch.

**Acceptance:** over-credit, incompatible quantity/restock, modified replay and stale-history submissions fail without creating another request.

### M15 Credit approval, posting and linked refund

**Build:** pending/approved/rejected/posted history, authorized approve/reject with reason, post, posted-only memo PDF and a separate linked refund request/history.

**Policies:** approval and posting are separate stages, but current behavior does not enforce different people. Backend posting rechecks scope/caps and retains original invoice identity/financial facts. Refund requires a posted memo, is capped to credit and actual recorded refundable tender, excludes CWT, and does not reverse revenue/VAT again. A refund record does not transfer money through a bank/card provider. Pause all write actions while either history refreshes.

**Acceptance:** repeated post does not produce another journal/document; rejected or unposted memo cannot support a refund; paid and unpaid cases preserve the correct outstanding and tender totals.

### M16 Setup: Company Profile

**Web:** `/accounting/company-profile`.

**Build:** one taxpayer profile per company: legal/trade name/logo; formatted TIN and five-digit registered suffix; TIN issue date, registering office/RDO, COR reference; optional electronic permit number/issue/valid-until and PTU; goods/services issuing scope and line of business; taxpayer type/size, registration date, PSIC/business category; address/ZIP/email/phone; VAT/Non-VAT status; tax relief and basis; repeatable registered-tax type/form/start/frequency/due instructions. Software/provider-managed fields remain read-only.

**Policies:** administrator/company-profile authority is required for changes; keep read-only contexts read-only. Validate the five-digit suffix, date ordering, permit reference before permit dates, explicit registration/scope, tax-relief basis and maximum 50 valid tax entries. Company logo supports PNG/JPG/WebP up to 5 MB through its prepared upload. Do not infer a permit or registration from a logo or company name. Preserve current company identity and unrelated onboarding drafts. Show saved versus unsaved changes and server errors.

**Acceptance:** wrong-company saves are denied; reopening the page is read-only work until Save is confirmed; a failed save retains entries without claiming setup completion.

### M17 Setup: Invoice Setup

**Web:** `/accounting/invoice-setup`.

**Build:** current company/branch and saved series overview; links to company/tax/branch setup; document title, number length, branding/logo, printed seller details, matching VAT/Non-VAT preview, Save Template and Discard Changes.

**Policies:** start editing disabled until server verification. Keep number counters informational; template save does not issue or reset a series. Choose the company-registration default before hydration and prevent stale branding across companies/formats. Changes apply to new documents; existing issued copies remain retained. Upload limits come from the current logo service.

**Acceptance:** saved/current template and preview match the active seller; Discard restores loaded settings; loading is not misreported as administrator denial.

### M18 Setup: Tax Settings

**Web:** `/accounting/tax-configuration`.

**Build:** code, name, treatment, supported rate, effective-from/to dates, default, discount VAT rule, notes and active/archive states.

**Policies:** obey seller registration and supported backend treatment/rate rules; validate real dates, valid periods and company-scoped code/default rules. Non-VAT configuration must not fabricate output VAT. Master-data changes cannot reprice already-issued invoices. Do not expose arbitrary tax formula editing as a mobile shortcut.

**Acceptance:** incompatible rates/treatments and invalid periods are rejected; new invoice options use current effective settings, while saved invoice amounts remain unchanged.

### M19 Setup: Branch & Numbering

**Web:** `/settings/branches`.

**Build:** branch directory, name/address, series code, TIN branch suffix, active/head-office facts and per-document series prefix/range/next/last-issued/permit metadata.

**Policies:** only authorized administrators write. Internal series code and registered TIN suffix are distinct fields; do not equate every displayed code format. The current branch editor uses three-digit series codes, with 000 as head office, while legacy storage/display may use five digits. Head-office numbers continue the existing company series. Reject rewinds, collisions and invalid/exhausted ranges through the server. Preserve separate sales/service/commercial series rules.

**Acceptance:** branch edits do not reset an issued counter; reporting selection does not create an issuing branch; server rejection retains the user's form.

### M20 Setup: Terminals

**Web:** `/accounting/pos-terminals`.

**Build:** terminal code, active registered branch, MIN, serial, model, software version, PTU, accreditation, training mode, recorded connection status, notes/status and read-only assigned series. List/view/create/edit/archive; restore to Draft. Do not include the assigned series in terminal mutation bodies.

**Policies:** a mobile installation is not automatically a registered terminal. Code/MIN/serial must satisfy existing uniqueness rules. Active production terminals with training disabled need PTU/accreditation/software version; branch must be verified against the active own-company registry. The current raw terminal DTO chooses branch by name: a stable-ID DTO is a coordinated backend change. Do not use a phone's hardware ID as authority or allocate a terminal's invoice numbers locally. Existing terminal facts retained in saved documents are historical evidence.

**Acceptance:** a terminal from another company or incompatible branch cannot issue; reinstalling the app does not silently create another registered terminal or number series.

### M21 Setup: Customers

**Web:** `/accounting/customers`.

**Build:** customer number/type/name, TIN, email, phone, address, credit limit, AR status, notes, active/archive/restore and the protected walk-in record.

**Policies:** unique customer number per company; required non-walk-in contact/TIN/address fields follow current validation; credit limit is nonnegative. Respect Cash Only, Good Standing, Watchlist and Blocked policies through server validation. Preserve protected customer restrictions and historical invoice buyer snapshots when editing a master.

**Acceptance:** an archived/blocked buyer cannot bypass charge-sale controls through cached data; editing a customer does not change an issued invoice's saved buyer details.

### M22 Setup: Products and Services

**Web:** `/accounting/products-services`.

**Build:** Product/Service tabs plus legacy Fee compatibility; new records are Product or Service only, while existing Fee records retain their supported edit/archive behavior. Capture required description, Product SKU and derived barcode, optional billing unit, nonnegative price/cost, discountable and food/restaurant flags, statutory eligibility classification/evidence, applicable LPG kg/kerosene litres per unit, notes/status and archive/restore. Inline quick-create must preserve omitted classification facts.

**Policies:** a catalog classification must contain reviewed eligibility evidence; do not infer it from an item name. Active item type must match issuing scope and Product SKU/barcode uniqueness rules. Tax treatment is selected on invoice lines, not stored as a catalog tax mapping. Archive instead of deleting financial history. Current catalog cost cannot replace original issued facts in a return or PDF.

**Acceptance:** inactive or invalid items do not silently enter a new invoice; changing catalog price/tax does not recalculate a saved issued invoice; authorized inline creation returns the saved item identity once.

### M23 Setup: User Management

**Web:** `/accounting/user-management`.

**Build:** staff search/role/status filters and counts; create/edit/deactivate own-company users; email/display/full name, username/position, temporary password on create, supported Admin/Accountant role, active state, assigned branch and page checklist with Dashboard mandatory. Use `users.list/get/create/update`. The page's Delete action means deactivate with `isSuspended:true`, not hard deletion. Do not add admin password/hard-delete controls merely because another contract contains them.

**Policies:** administrator-only operations must remain server-enforced. Admin branch is company-wide/null; staff require one active assigned branch. Reject self-role change/self-deactivation, unsupported escalation, another company's branch and admin-only grants to staff. Preserve untouched grants on edit and first-login temporary-password change. Real assignment/security changes invalidate stale sessions; ordinary profile edits do not. Keep read-only versus accountant versus administrator effects distinct from navigation labels.

**Acceptance:** changing staff assignment invalidates old authority; ordinary profile edits preserve sessions; an old cached grant cannot authorize a subsequent API mutation.

### M24 Offline preparation and draft queue

**Build:** connection/preparation status, active user/company/branch, prepared setup snapshot and revision, local draft list, OFF reference/capture time, pending/failed/unconfirmed/synced outcomes, manual sync/review and explicit local deletion.

**Policies:** require online preparation and a concrete branch before offline capture. The current lease ends at 24 hours or session expiry, whichever is earlier; draft payload limit is 128 KiB with 200 unsynced rows. Preserve `OFF-YYYYMMDD-HHmmssSSS-<operation UUID>` once generated, original actor/workspace and exact request hash. Device time is provenance only. Sync deterministically while the app is open; continue after interruption only with the same supported operation. Do not upgrade old unverifiable queue entries by rewriting their request. Native storage, encryption, worker lifecycle and complete per-account logout cleanup must be implemented separately.

**Acceptance:** airplane mode capture survives restart; same-operation replay creates at most one server record; wrong user/company cannot sync it; accepted sync remains a draft with visible mapping; logout cleanup warns about unsynced loss.

### M25 Manual invoices during downtime

**Web:** `/accounting/manual-invoices`.

**Build:** read-only legacy/manual paper history, period filter, refresh/read/empty/error states and print. Link to the Downtime Report for its separate online report-only paper-register form; do not add issue/post actions to this legacy history screen.

**Policies:** preserve the paper original and distinct paper-register/legacy row identities. Financial replacement is gated. A source-record copy is not an original scan. Current paper-copy access requires company-wide All branches review because paper-register branch provenance is not reliable; it rejects a concrete branch scope. Do not infer staff access from the recorder or device's current branch.

**Acceptance:** registering or viewing the copy creates no financial transaction or buyer token; date-only evidence remains date-only in the report; a changed retry cannot overwrite the original.

### M26 Official offline numbers and reconciliation

**Web:** `/accounting/offline-official-numbers` and `/accounting/offline-reconciliation`.

**Build:** retained historical block/issued-number facts, provisional-to-server mapping, status/error/review information and supported notice/document links.

**Policies:** new official-number reservations and finalizing old reserved-block drafts remain gated. A contract named reserveOfflineBlock is not authority to enable it. Reconciliation acknowledges the exact serial allocated by the server; it cannot renumber invoices, rewind a series or reorder prior issuance. Old paper/recovery requests cannot replay automatically.

**Backend scope gap:** current reconciliation and notice read paths use company predicates without branch predicates. Resolve and test the intended policy before exposing them to assigned-branch staff. Adding client-side branch filtering does not establish authorization.

**Acceptance:** mobile cannot issue an OFF reference as an official invoice or activate reservation through a hidden route; reconciliation leaves original serials intact.

### M27 Downtime report

**Web:** `/accounting/reports/invoices-issued-during-downtime`.

**Build:** date/device-user filters, retained paper/offline/legacy evidence and totals, supported CSV/PDF export, plus the online report-only paper-register form for authorized writers. Capture original booklet serial/date, optional customer/device/details and recorded VATable/VAT/exempt/zero-rated/total amounts, retaining date precision.

**Policies:** recording paper evidence creates no electronic serial, revenue/VAT journal, payment, inventory movement or public buyer token. Never default an unknown original date/time to now. Identical company/serial/source-fact retries return the retained record; changed facts conflict, and an existing legacy serial blocks duplicate registration. Keep source precision, device capture, server receipt and official issuance distinct. Do not copy Dashboard limits by assumption. Current report/export loading is company-scoped without reliable branch predicates; restrict assigned-staff rollout until the backend policy is resolved.

**Acceptance:** a paper record and linked source copy cannot double sales totals; the same filter produces consistent preview/export evidence without invented timestamps.

### M28 Public buyer view and authenticated scan destination

**Web:** `/buyer-invoice/[token]` and `/accounting/sales-invoice/scan/[id]`.

**Build:** buyer invoice/PDF/expired-link states and an authenticated staff scan destination. Configure verified app links/deep links only for the approved hosts and route forms.

**Policies:** public links expose only the bound eligible invoice until expiry; a staff QR still requires the proper session/company/branch. Neither token nor numeric invoice ID grants workspace access. Do not log tokens or cache buyer/private PDF data across accounts. A deep link must pause for sign-in when appropriate and reauthorize after it.

**Acceptance:** altered IDs, foreign company, expiry and unsupported-host QR scans are handled without disclosure or arbitrary external navigation.

### M29 Historical invoice evidence in the editor

**Build:** the existing historical-record mode within invoice capture: evidence type, source workbook/sheet/cells or original reference, original source date/number, recorded seller/tax facts, saved amounts and unconfirmed-state labels. Show Save Historical Draft separately from ordinary electronic issuance. The current editor has no confirmation controls and saves both historical confirmation flags as false.

**Policies:** recorded source evidence does not create a new sale, prove receipt of payment or confirm a receivable. The existing post guard requires original-invoice evidence, original official number and already-confirmed historical financial/receivable facts. That guard is not an existing mobile/web confirmation workflow. Do not add checkboxes that bypass it without a reviewed evidence-confirmation feature. A client-ledger extract is not automatically an issued original. Do not backdate a newly issued electronic invoice to the source date or distribute historical records through the ordinary buyer-sharing path.

**Acceptance:** absent original evidence or confirmations prevents posting; save retains source provenance and unconfirmed labels without inventing payment or another official number.

## 6. Financial and document parity

Use the existing schema/calculation fixtures as the shared golden cases. The mobile UI can estimate for feedback, but the server result wins. Required fixtures include VAT-inclusive/exclusive, VAT-exempt and zero-rated lines, Non-VAT SSPT/exempt splits, mixed treatment, ordinary discounts, verified statutory benefits, CWT, partial collections, returns and price credits, refund settlements, zero/rounding edges and rejected ambiguous legacy facts.

Do not translate statutory benefits into a generic discount picker. Implement the recorded eligibility, item coverage and verification facts. Existing programme rules include different bases, VAT treatment and purchase limits. Where the mobile language cannot reuse TypeScript contracts, exchange approved input/output fixtures and run both clients against the same server results. Reverify legally sensitive programme mappings before release rather than treating this handoff as tax-policy approval.

The current invoice presentation fills short A4 pages, retains four ruled item rows and complete applicable tax/total/acknowledgement/signature sections. Long documents paginate without dropping lines. The small 56px QR sits hard left below the acknowledgement and above the permit footer, with no caption. Use the backend's PDF to preserve that layout; native screen cards may adapt for a phone. Do not shrink or redesign the official invoice body as a phone receipt. Drafts remain marked DRAFT – NOT ISSUED.

The archive retains captured originals and later versions. Buyer link expiry, retention metadata, actual object preservation and access after commercial termination are separate matters. Current retention has an engineering minimum target and no automatic purge; do not implement an age-based mobile delete or promise permanent buyer/subscriber access.

Sources: [calculation contract](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/invoice-calculation.ts), [statutory implementation](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/statutory-invoice-discounts.md), [current QR/layout rules](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/invoice-qr-restoration.md), [archive policy](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/archive-retention-policy.md), [credit scope](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/invoice-credit-memos.md).

## 7. Mobile/backend integration work

| Work item | Required decision or implementation |
| --- | --- |
| API entry point | Backend team publishes one configured mobile gateway/base URL per environment. Existing web pages use both versioned backend routes and Next.js adapters; do not assume every browser URL is a direct mobile REST endpoint. |
| Session transport | Validate the current opaque database-backed Better Auth session flow in a native client. Approve cookie handling, trust/origin rules, session renewal/revocation, requested 2FA and reset return links. Do not invent bearer JWTs or scrape a WebView's cookies. |
| Contract export | Publish a pinned OpenAPI/contract artifact and typed input/output examples. Preserve date, money, enum, UUID, nullability and error semantics. Contract route names may be legacy while their current product labels differ. |
| Workspace headers | Carry `x-workspace-user-id`, `x-workspace-company-id`, `x-workspace-branch-id` and reject stale-scope responses. A local context generation can isolate caches; it is not an existing server API field. Company switch changes server session selection; clear stale data on all open app views after a switch or return from background. |
| Setup adapters | Expose or formally support the existing company/setup/customer/catalog/terminal adapters for native use, with the same action permissions, schema readiness and validation. Do not write around them directly to the database. |
| Financial retry | Document the actual idempotency contract for each write. Credit/offline operation keys are explicit; ordinary create/payment inputs do not justify assuming a universal idempotency header. Add backend replay support before permitting unattended retries for unprotected operations. |
| Collection API | PaymentsModule retains internal settlement services but mounts no general payments controller. Decide whether standalone mobile collections are in scope, then expose typed authorized endpoints, retry behavior and history/receipt access before building a working collection screen. |
| PDF/content | Support authenticated binary or existing contract delivery, version/history/preparation status and integrity checks. Do not embed private storage credentials or bypass authorization with permanent object URLs. |
| Device capabilities | Implement camera/file permissions, QR parsing, document viewer, OS share/print and protected local draft storage. A denied permission needs a usable manual alternative. |
| Foreground/background | Resume session/workspace validation before replaying work. Existing browser sync requires an open app; OS background delivery is additional mobile work and must not be promised until implemented and tested. |
| Local security | Use OS-protected keys/credential storage and an approved encrypted draft/cache design. Define purge, export, backup exclusion and logout behavior. Biometrics may protect local unlock but do not replace server authentication/authorization. |

Primary platform references: [Apple Keychain services](https://developer.apple.com/documentation/security/keychain-services) and [Android Keystore](https://developer.android.com/privacy-and-security/keystore). These protect different types of secrets/keys; backend and mobile security owners must approve the actual session and storage design.

### API family map

All paths below are contract/controller-relative beneath the configured versioned API gateway. The mobile team must verify the published OpenAPI transport, request encoding and permissions; this table is not a substitute for the schemas.

| Family | Existing operations and paths |
| --- | --- |
| Session | Better Auth `/auth/*`; current web sign-in is `/api/v1/auth/sign-in/email`. Application registration is `/registration`; password reset uses typed `users` operations, not disabled generic auth paths. |
| Workspace | `/client-workspaces`, `/client-workspaces/switch`, `/branch-workspaces` |
| Invoice | `salesInvoices.list/get/create/update/post/preview/recordPrint`; `/sales-invoice-official-receipt/invoices` and `/{id}` actions |
| Template | `salesInvoices.getTemplate/updateTemplate`; `/sales-invoice-official-receipt/receipt-template/{companyId}` |
| Collection | Contract only: `payments.list/get/create` describes `/payments`, but PaymentsModule currently has no controller. Publish an authorized mounted API before native use. Internal cash-sale settlement remains separate. |
| Credits | `invoiceCredits.listCreditMemos/requestCreditMemo/approveCreditMemo/rejectCreditMemo/postCreditMemo/creditMemoPdf`; `/invoice-credits` and `/{id}` actions |
| Linked refunds | `invoiceCredits.listRefunds/requestRefund/approveRefund/rejectRefund/postRefund`; `/invoice-credits/refunds` and `/{id}` actions |
| Branch setup | `einvoiceFunctional.branchDirectory/branchSeries/saveBranch/saveBranchSeries`; `/einvoice/branches`, `/einvoice/branch-series` |
| Buyer delivery | `einvoiceFunctional.createBuyerLink/sendToBuyer/buyerDeliveryHistory/publicInvoice/publicInvoicePdf`; `/einvoice/*` |
| Dashboard | `invoiceReports` overview/export operations; use the corresponding invoice-reports contract |
| Setup state | `/setup/state`, `/setup/module-records`, `/setup/save-step`, `/setup/skip-step`, `/setup/finish-onboarding`, `/setup/complete`; explicit tax preset initialization only, no automatic seed on read |
| Customers/catalog/terminals | Raw REST GET/POST `/workspace-data/customers`, `/workspace-data/products-services`, `/workspace-data/pos-terminals`, plus branch directory; web aliases forward `/customers`, `/products-services`, `/pos-terminals`. Preserve `{mode,id,...draft}` and quick-create adapter semantics. |
| Team/account | Typed `users.list/get/create/update`, owner signature and application password operations; supported multipart upload adapter for avatars/signatures and prepared company-logo upload |
| Offline/downtime | `GET /offline/context`, `POST /offline/sync` sales-draft protocol; compatibility `/einvoice/offline-serial-sync` is separate. Functional manual/paper/block-history/reconciliation/report operations remain subject to their gates and scope gaps. |
| Archive | `GET /accounting/documents?invoiceId=…`, `GET /accounting/documents/{id}/content`, `POST …/{id}/retry`, `POST …/{id}/qr-copy`; PDF stream reads are distinct from preparation/rendition writes. |
| Draft PDF | Explicit pure renderer `/accounting/invoice-pdf` with receipt data; returns rendered draft bytes and does not issue an invoice. |

Contract sources: [payments](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/modules/v1/payments/payments.contract.ts), [credits and refunds](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/modules/v1/invoice-credits/invoice-credits.contract.ts), [functional invoicing](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/modules/v1/einvoice-functional/einvoice-functional.contract.ts), [reports](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/packages/contracts/src/modules/v1/invoice-reports/invoice-reports.contract.ts), [authentication](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/authentication.md).

### Source-backed prerequisites to close

| ID | Gap or decision | Required before release |
| --- | --- | --- |
| G01 | Native opaque-session transport and activity renewal are not implemented by browser cookies alone | Backend/mobile prove login, renewal, revocation, trusted origins and background/resume using the approved native transport. |
| G02 | Web login has no inspected completion screen for a returned second-factor challenge | Mobile/backend complete OTP challenge, expiry, resend and recovery acceptance before enabling challenged accounts. |
| G03 | Collection contracts exist but no payment controller is mounted | Product confirms scope; backend exposes and tests the collection API before mobile advertises collections. |
| G04 | Reconciliation, downtime report/export and notice reads have company-only predicates | Backend/security define and enforce assigned-branch access, or explicitly restrict these screens to authorized company-wide reviewers. |
| G05 | Browser logout cleanup does not visibly cover every branch-suffixed snapshot/cache key | Native implements complete per-account cache/draft/key lifecycle and proves shared-device isolation. Preserve unsynced work only through explicit approved policy. |
| G06 | Several setup directories use untyped REST bodies and uneven server validation | Publish DTOs and enforce required validation server-side. Customer billing fields must not depend solely on the old web form. |
| G07 | Terminal mutation identifies branch by name | Preserve the actual adapter for compatibility or introduce a coordinated stable-ID contract; never silently reinterpret the field as a branch ID. |
| G08 | Generic setup controls do not uniformly consume read-only workspace state | Native explicitly renders effective read-only actions and backend guards remain authoritative; test every setup mutation with a viewer session. |

Evidence: [payment module](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/modules/v1/payments/payments.module.ts), [login hook](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/web/features/auth/login/api/login.hooks.ts), [offline serial read paths](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/modules/v1/einvoice-functional/offline-serial.service.ts), [paper-copy access](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/modules/v1/einvoice-functional/paper-electronic-copy.service.ts), [offline runtime](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/web/features/offline/lib/offline-runtime.ts), [customer adapter](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/modules/v1/workspace-data/customers.ts), [terminal adapter](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/apps/backend/src/modules/v1/workspace-data/pos-terminals.ts).

## 8. Features that must remain unavailable

1. **Direct BIR submission and approved standalone JSON export:** currently gated pending an approved versioned standalone schema, authorized sandbox, measured acceptance and reviewed code activation. Legacy CAS v2.1 code, passing fixtures or old accepted rows do not open the gate.
2. **CWT-only correction credit memos:** no implemented workflow that changes CWT/net due while retaining sales/output VAT. Do not repurpose a sales price reduction.
3. **New final official offline number reservations/issuance:** OFF references are drafts; historical block records are not an enabled new reservation feature.
4. **Financial electronic replacement of paper downtime originals:** current paper register/source-copy flow is non-posting. Prevent double revenue, tax and payments.
5. **Unapproved commercial automation:** no invented mobile subscription prices, cancellation timetable, archive retrieval entitlement or automatic termination/purge.
6. **Assumed independent approver or warehouse automation:** the present credit approval flow does not enforce a second person, and restock evidence does not establish a complete warehouse stock movement module.

Keep these items in the backlog as decisions/features with explicit acceptance criteria. Do not label them implemented because a legacy contract exposes a method name.

Sources: [standalone BIR release gate](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/bir-standalone-integration-gate.md), [paper policy](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/paper-invoice-recovery-policy.md), [commercial decisions](https://github.com/Quanby-IT-Solutions/accounting/blob/48692f39/docs/e-invoicing-commercial-decisions.md). Regulatory references: [BIR RMC 98-2026 digest](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf) distinguishes electronic invoicing and sales reporting; [BIR RMC 112-2026 section II.9–10](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026_redacted.pdf) distinguishes CWT correction memos from sales reductions.

## 9. Delivery sequence and team responsibilities

| Stage | Mobile team | Backend/security/QA counterparts | Exit condition |
| --- | --- | --- | --- |
| A Contract and policy freeze | Inventory M01–M29; agree phone navigation, supported OS and local-data behavior | Publish API/session transport, DTOs, permissions, gates and synthetic fixtures | Native login/workspace/read-only proof works against an approved test environment |
| B Online foundation | Session recovery, workspace switch, Dashboard, invoice register/detail, saved PDF | Verify tenant/branch guards, report admission and archive access | No cross-user/company data after switch, logout or late response |
| C Setup and issuance | Eight Setup screens, pickers, editor, tax/benefit review, create/post | Shared calculation fixtures, readiness and numbering; approve unknown-outcome handling | Cash and charge issuance match web with no duplicate serial/sale on retries |
| D Adjustments and approved collection scope | Credit lifecycle, linked refund, delivery; add collection/history only after its API prerequisite | Mount approved collection API where in scope; verify tender/CWT caps, replay, journals, snapshots and SMTP history | Synthetic credit/refund and any approved collection flow reconcile without double sales/VAT reversal |
| E Offline and downtime | Prepared encrypted draft store, queue, interrupted sync, paper register and read-only histories | Idempotency, capability checks, gated actions and source precision | Airplane-mode/restart/switch/replay tests pass; no offline final issuance |
| F Release hardening | Accessibility, small-screen forms, keyboard, camera/share/print, upgrade recovery | Security tests, operational PDF/storage checks, release evidence and policy sign-off | All required matrix cases pass; unsupported/gated features remain inaccessible |

These stages are dependencies, not committed dates or staffing estimates. Product owns scope decisions; finance/policy owners approve calculation and regulatory use; backend owns authoritative writes; mobile owns native UX/storage; QA owns cross-client parity evidence. Assign named owners before scheduling.

## 10. Release acceptance matrix

- **Access:** business admin, firm admin, assigned staff and read-only contexts; revoked assignment; foreign company/branch IDs; direct deep link without a page grant; stale permission refresh.
- **Session:** bad password, locked/suspended, requested 2FA, required change, reset expiry, server timeout, background/resume, logout with unsynced drafts and a second user signing in.
- **Workspace:** sole/head-office default, saved All branches, no valid branch, company switch with an open form/PDF/request, late response and two concurrent app views.
- **Invoices:** cash/charge, free-text/catalog, protected walk-in, blocked credit customer, empty and zero/rounding edges, invalid template, inclusive/exclusive VAT, Non-VAT split, benefits/CWT, large line count, create success followed by post failure, duplicate tap and lost response.
- **Documents:** exact saved version, original retained, pending renderer/storage, preparation retry, read-only download, expired buyer link, foreign/stale scan, full A4 layout, no missing tax/total/signature sections and long-document pagination.
- **Collections:** partial then final payment, tender/change/withholding distinction, no cash refund of withholding, unknown outcome and one saved document per confirmed collection.
- **Credits/refunds:** quantity versus price, pending reservations, max remaining quantity/gross/VAT, unchanged original, approve/reject/post/repeat, history refreshing, posted-only PDF, paid/unpaid, actual tender cap and no duplicate financial reversal.
- **Offline:** preparation missing, stale/foreign context, same-millisecond UUID uniqueness, persistence across restart/upgrade, exact replay, conflicting payload, reconnect during session expiry, lost acknowledgement, no payment on sync and old queue requiring review.
- **Downtime/gates:** original date precision, identical/conflicting paper retry, no electronic replacement posting, historical number visibility, reservation denied and zero BIR outbound traffic while gated.
- **Reports:** matching filters for totals/preview/export; 366-day/100-row/10,000-row rules where applicable; draft/historical exclusion; tender refund independence and unsafe CSV cell handling.
- **Native safety:** protected storage, log/token redaction, denied camera/file permissions, approved deep links, app background termination, offline data cleanup and accessible labels/focus/text scaling.

Run accounting and retry/concurrency tests on synthetic records in an isolated environment. Do not use real customer invoices, production passwords or live financial posting as mobile regression fixtures. Real PostgreSQL concurrency, deployed storage recovery and device lifecycle tests must be evidenced separately; mocked web tests do not prove those properties.

## 11. Handoff package checklist

Before development starts, give the team the pinned API/OpenAPI artifact, sandbox base URL and synthetic accounts per role, sample request/response/error bodies, calculation fixtures, saved PDF samples for each layout, approved navigation, company/branch switching rules, offline operation protocol and the disabled-feature list. Scope M01–M29 explicitly; M12/F4 collections require a new exposed API rather than simple web parity. Credentials belong in the approved secret channel, never this document or the repository.

Before release, collect mobile/backend version identifiers, test results for the matrix above, original-document/version parity, duplicate/retry evidence, session/tenant isolation results, a device migration/logout rehearsal and named acceptance from product, backend, security and accounting/policy owners. A mobile UI that resembles the web system is incomplete until these behaviors match.

### Source precedence and maintenance

The pinned current code and feature-specific policy documents govern this handoff. Some general historical documentation contains older presentation details: for example, old transaction-document notes describe a bottom-right QR/caption. The current QR restoration policy and renderer use the small bottom-left QR without a caption. Legacy route/contract names also remain for compatibility; they must not reactivate retired modules or closed features.

Recheck this handoff when the source baseline, API contracts, permissions, statutory mappings, offline protocol or regulatory gate changes. Native OS choice, framework, distribution channel, push notifications, background sync guarantees and commercial offboarding terms require separate team decisions; none is presumed here.

### Page implementation sources

Use the pinned files below to resolve full field/enum/validation details. File presence alone does not establish that a controller is mounted or a gated operation is enabled.

- Access and onboarding: `apps/web/features/auth/`, `packages/auth/src/config.ts`, `packages/contracts/src/password-policy.ts`, `apps/web/core/lib/setup-progress.ts`, `apps/backend/src/modules/v1/setup/`.
- Workspace: `apps/web/features/client-workspaces/`, `apps/web/features/branch-workspaces/`, `packages/auth/src/workspace-session.ts`, `packages/db/src/workspace-access.ts`, `apps/backend/src/common/security/company-branch-scope.ts`.
- Main invoices and historical mode: `apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx`, `apps/backend/src/modules/v1/sales-invoice-official-receipt/`.
- OCR: `apps/web/features/source-document-ocr/`; current forms and upload ticket protocol define the accepted extraction/replacement behavior.
- Setup pages: `apps/web/app/(site)/(workspace)/accounting/company-profile/page.tsx`, `tax-configuration/page.tsx`, `receipt-template/page.tsx`, `customers/page.tsx`, `user-management/page.tsx`; canonical invoice setup reuses receipt-template in workspace mode.
- Branch settings: `apps/web/app/(site)/(workspace)/settings/branches/page.tsx`; current functional branch/series service supplies authority and counter rules.
- Item and terminal managers: `apps/web/features/products-services/`, `apps/web/features/pos-terminals/`, `apps/backend/src/modules/v1/workspace-data/`.
- Credit/refund UI: `apps/web/features/sales-invoice-official-receipt/components/credit-memo-workspace.tsx` and `invoice-credit-panel.tsx`; authoritative allocation/posting lives in `sales-returns` and `refund-transactions` backend modules.
- Documents and buyer sharing: `apps/backend/src/modules/document-archive/`, `apps/web/features/transaction-documents/`, `apps/web/features/sales-invoice-official-receipt/components/invoice-qr.tsx` and `invoice-pdf-preview.tsx`.
- Offline/downtime: `apps/web/features/offline/`, `apps/backend/src/modules/v1/workspace-data/offline.controller.ts`, `apps/backend/src/modules/v1/einvoice-functional/offline-serial.service.ts`, paper-copy service and the functional contracts.
