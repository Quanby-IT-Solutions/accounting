---
description: NestJS backend conventions for apps/backend
globs: ["apps/backend/**/*.ts"]
alwaysApply: false
---

# NestJS Backend Rules (`apps/backend/`)

## Directory Organization

```
apps/backend/src/
├── common/              # Cross-feature NestJS modules and building blocks
│   ├── database/        # database.client.ts (singleton db)
│   ├── dates/           # philippine-business-date.ts (P06)
│   ├── decorators/      # api-endpoint.decorator.ts
│   ├── filters/         # HttpExceptionFilter
│   ├── interceptors/    # IdempotencyInterceptor, CollectionRealtimeInterceptor
│   ├── orpc/            # ORPCCommonModule
│   ├── pipes/           # file-validation.pipe.ts
│   ├── realtime/        # socket gateway, realtime bus
│   └── security/        # FreshActorGuard, page-access, actor-policy, workspace scope
├── config/              # env.config.ts, app.config.ts, api-versions.config.ts, auth, swagger
├── modules/
│   ├── v1/              # Versioned API feature modules (v1.module.ts)
│   │   └── [feature]/
│   │       ├── [feature].module.ts
│   │       ├── [feature].controller.ts
│   │       ├── [feature].service.ts
│   │       └── [rule-or-topic].spec.ts
│   └── [service]/       # Unversioned infrastructure: ocr, upload, s3, storage-*, document-archive, bir-eis, ...
├── utils/               # Framework-agnostic helpers
├── app.module.ts        # Root module and global providers
├── bootstrap.ts         # Middleware chain (order is binding, see docs/DOMAIN-MODEL.md)
└── main.ts
```

> Accounting: there is no `shared/` folder. Guards, decorators, interceptors and pipes live under `common/` (`common/security/`, `common/decorators/`, ...). Put new ones there.

## Folder Purposes

| Folder        | Purpose                                     | Example Contents                                  |
| ------------- | ------------------------------------------- | ------------------------------------------------- |
| `common/`     | Code used by several features               | `security/fresh-actor.guard.ts`, `dates/`         |
| `config/`     | Environment and app configuration           | `env.config.ts`, `api-versions.config.ts`         |
| `modules/v1/` | Business feature modules, versioned         | `sales-invoice-official-receipt/`, `users/`       |
| `modules/*`   | Unversioned infrastructure services         | `ocr/`, `upload/`, `storage-backup/`              |
| `utils/`      | Pure utility functions                      | `openapi.ts`                                      |

## File Naming Conventions

- **Modules**: `[feature].module.ts`
- **Controllers**: `[feature].controller.ts`
- **Services**: `[feature].service.ts`
- **Rules and helpers**: `[topic].ts` next to the service (`invoice-issuance-date.ts`, `invoice-posting-tax.ts`)
- **Tests**: `[topic].spec.ts` next to the file being tested
- **Guards / Decorators / Interceptors / Pipes / Filters**: `[name].guard.ts`, `[name].decorator.ts`, `[name].interceptor.ts`, `[name].pipe.ts`, `[name].filter.ts`

## Contracts: oRPC implement

Endpoints are defined in `packages/contracts/src/modules/v1/<feature>/<feature>.contract.ts` and implemented with `@Implement` + `implement(...).handler`:

```typescript
import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { v1 } from "@/config/api-versions.config"

@Controller()
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	@Implement(v1.users.list)
	async listUsers(@Session() session: UserSession) {
		return implement(v1.users.list).handler(async ({ input }) =>
			withHttpErrors(() => this.usersService.listForActor(session?.user?.id, input?.role))
		)
	}
}
```

> Accounting: contracts are oRPC (`oc.route(...).input(...).output(...)`), not `createZodDto` DTOs with `@Body()` and `@ZodSerializerDto`. Follow the `@Implement` pattern above.

- Register a new route in `config/api-versions.config.ts` only if it should be active in this app. That file filters the contract down to the active invoicing surface.

## Database access

```typescript
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { userPageAccess } from "@repo/db/schema"

const rows = await createDBClient().select().from(userPageAccess).where(eq(userPageAccess.userId, actor.id))
```

> Accounting: services use `createDBClient()` from `@repo/db/client` (or `db` from `@/common/database/database.client`), not an injected `@Inject(DB)` provider.

- Reads and writes go through existing tables only. No schema change (`project-rules.md` §1).
- Multi-row financial writes use a transaction (`db.transaction(...)`).

## Access and workspace scope

- `FreshActorGuard` is the global `APP_GUARD`. It resolves the actor from the session, checks the `x-workspace-*` headers and binds the actor (`workspace-context.ts`). Do not add another auth guard or role guard.
- Declare page requirements on actions with `@RequireAnyPage("/accounting/...")`, `@RequireSetupPage(...)` or `@RequireCustomerMutationPage()` (`common/security/require-any-page.ts`). Use route paths from `@repo/contracts` `app-routes.ts`. **No permission keys** (PRD D6).
- A ticket that needs a page-grant refusal audited (P15) marks the controller or handler with `@AuditPageDenial({ module, entityName })` (`common/security/audit-page-denial.ts`): `FreshActorGuard` then writes one masked `audit_logs` row through `recordWorkspaceAudit` and still answers the same 403. Unmarked endpoints write nothing. On a marked endpoint the guard also audits its read-only refusals (viewer workspace, no write authority) with a `reason` (WSP-3). Users: `invoice-reports` (DSH-1), `document-archive` (INV-2), `setup` skip-step, finish-onboarding and complete (WSP-3), and save-step (SET-1), `invoice-credits` listCreditMemos, listRefunds and creditMemoPdf (CRD-1) requestCreditMemo (CRD-2), approveCreditMemo and rejectCreditMemo (CRD-3), postCreditMemo (CRD-4), refundableBalance and requestRefund (CRD-5), and approveRefund, rejectRefund and postRefund (CRD-6), and `sales-invoice` createBuyerLink (DLV-1), sendToBuyer and buyerDeliveryHistory (DLV-2), salesInvoices scanLookup (DLV-3, `@AuditPageDenial`, entity "Sales invoice scan"), `GET /offline/prepare` (OFF-1, entity "Offline preparation"; it also audits its read-only refusals itself, because a GET is not refused for write authority by the guard), `einvoiceFunctional.manualInvoices` (OFF-5, module `manual-invoices`, entity "Manual invoice history"), `downtimeInvoices` (OFF-5, "Downtime invoice report") and `recordDowntimePaperInvoice` (OFF-8, "Downtime paper record", `SetMetadata`; a page-grant change mid-session answers the workspace-changed 403 first, which is not audited), `downtimeInvoiceExport` (OFF-7, "Downtime report export", `SetMetadata`; both limited to an assigned-branch staff member's branch, with no paper register rows; administrators and unassigned accounts unchanged) and the paper copy controller `GET /einvoice/downtime-paper-invoices/:id/copy` (OFF-5, "Paper source record copy", class-level `SetMetadata`), `einvoiceFunctional.offlineBlocks`, `offlineReconciliation` and `offlineSyncNoticePdf` (OFF-6, module `offline-reconciliation`, entities "Offline number blocks", "Offline reconciliation", "Offline sync adjustment notice"; the reconciliation and its notices are limited to an assigned-branch staff member's branch, administrators unchanged), and `POST /offline/sync` (OFF-2, entity "Offline draft sync": the controller audits the service's 403s and rethrows them unchanged; `OfflineWorkspaceMismatch` is audited with the reason `other_workspace`; both applied as `SetMetadata(AUDIT_PAGE_DENIAL, …)` because an existing spec stubs the controller's imports), and `POST /offline/audit-events` (RON-339, entity "Offline draft audit trail": audited the same way; another company or events recorded for another user are reason `other_workspace`). A refused Company Profile field throws `invalidCompanyField(field, message)`: the message is unchanged and `error.details.field` names the draft key.
- RON-357: `offlineAuditTrail.list` (`GET /offline-audit-trail`, `offline-audit-trail` module) is read-only and for company administrators only (`isCompanyAdministrator`: the verified `isAdmin` flag, the workspace administrator in a client workspace). The controller is marked `@AuditPageDenial({ module: "offline-audit-trail", entityName: "Offline audit trail" })` behind `@RequireAnyPage("/accounting/offline-reconciliation")`; a non-administrator who holds the page is refused before the handler with reason `administrator_required` (audited), and the service refuses again. It reads only the existing `audit_logs` rows of the offline and numbering kinds (`offline-audit-trail-kinds.ts`), scoped by `requireCompanyBranchScope`. No write, void, retire or release route sits beside it (`offline-audit-trail.spec.ts`): administrators cannot void a number.
- ACC-5B: `POST /account-deletion-requests` (`account-deletion` module) is marked `@AuditPageDenial({ module: "account", entityName: "Account deletion request" })` behind `@RequireAnyPage("/account")`. The controller also audits the service's 403 for a wrong email or password (reason `credentials_mismatch`) and rethrows it. `FreshActorGuard` treats the request as the user's own account change (like a password change), so a read-only or viewer workspace does not block it. The service reuses `UsersService.consumeResetBudget` (5 per user in 15 minutes) and `assertAnotherCompanyAdministrator` (409).
- SET-4: the tax record routes (`PATCH /setup/records/tax/:id`, `PATCH .../status`, `DELETE .../:id`) are marked `@AuditPageDenial({ module: "setup", entityName: "Tax configuration" })`. A refused tax field throws `invalidTaxField(field, message)` (message unchanged, `error.details.field` names the draft key), and a second active default tax code is a 409 on `isDefault`.
- RON-364: `GET /accounting-audit-entries` (`accountingAudit.page`) is the paged accounting audit trail for mobile: the class's `/accounting/audit-trail` grant, the branch from the verified workspace (never an input), pages cut from one 2,000-event window (the CSV export's size) and `sourceInvoiceId` for the record's invoice. `page`, `export` and `recordOutput` are marked `@AuditPageDenial` (module `accounting_audit`, "Accounting audit trail" / "Accounting audit output"); `list` and `get` stay unmarked.
- SET-2: `POST /setup/prepare-company-logo-upload` is marked like the Company Profile save (`@AuditPageDenial`, module `setup`, "Company profile") and audits an `administrator_required` refusal. Permit and registered-tax refusals carry `error.details.field` (`eInvoicePermit*`, `registeredTaxTypes`, `registeredTaxTypes.<row>.<column>`). `POST /upload/single` has no page grant (it also stores account avatars).
- SET-9: `users.create` and `users.update` carry `@RequireUserAdministration()` (User Management and company administrator) and `@AuditPageDenial` (module `setup`); a PATCH of only your own profile fields is not user administration (`common/security/self-profile.ts`). Nobody changes their own role or deactivates themself.
- RON-365: `einvoiceFunctional.localArchiveChecks` (`GET /einvoice/local-archive-checks`, `LocalArchiveChecksController`) is read-only, behind the two invoice grants, and marked `@AuditPageDenial({ module: "offline-reconciliation", entityName: "Local archive checks" })`. It returns only the five `LOCAL_ARCHIVE_*` findings, with the exported `localArchiveIssues` that `GET /bir-eis/reconciliation` also uses, in the same company and branch scope (`requireCompanyBranchScope`). It never reads `eis_submissions` or `eis_submission_attempts`. Keep `localArchiveIssues` and its SQL in `bir-eis/eis-reconciliation.ts`: an existing test compiles that file on its own.
- SET-5: `einvoiceFunctional.saveBranch` and `saveBranchSeries` audit refusals (`module setup`, entity `Branch` / `Branch series`); `branch-setup-audit.ts` audits the administrator rule. A branch with a series or issued numbers cannot change its series code (409).
- RON-366: a refused `POST /branch-requests` names its field in `error.details.field` (a detail key, or `bir-registration`) through `branch-request-refusal.ts`; the messages are unchanged.
- RON-367: `branchRequests` listReview, decide and the reviewer document download are marked `@AuditPageDenial({ module: "onboarding", entityName: "Branch request review" })`. `FreshActorGuard` refuses an account that may not review before it resolves a workspace; on a marked handler it now writes one denial row (reason `administrator_required`, no required pages, the account's own company) and answers the same 403. The application review routes are unmarked and unchanged.
- SET-13: `PATCH /workspace-data/document-series` (the invoice footer's loose-leaf permit) is marked `@AuditPageDenial({ module: "receipt-template", entityName: "Invoice footer" })`. SET-14: `POST /setup/initialize-records` (the tax preset) is marked `@AuditPageDenial` (module `setup`, entity "Tax configuration"). SET-16 uses `DELETE /setup/records/tax/:id`, already marked (SET-4).
- SET-3: `sales-invoice` updateTemplate is marked `@AuditPageDenial({ module: "receipt-template", entityName: "Invoice template" })`: a forced save without the Invoice Template grant, or from a read-only session, answers 403 and is audited.
- SET-6: `POST /workspace-data/pos-terminals` audits refusals (`module setup`, entity `POS terminal`) and parses `@repo/contracts/src/pos-terminal-dto`; `branchId` is additive beside the branch name.
- INV-15, CRD-7: the data downloads the mobile app calls audit a refusal with `SetMetadata(AUDIT_PAGE_DENIAL, …)` (the `invoice-json.controller.spec.ts` stubs the controller's imports): `GET /invoice-json/{id}` and `/sales-data` (module `document-archive`, entity "Invoice data download"; the BIR preview routes `/eis-preview` and `/eis-preview/files` stay unmarked and gated), `POST /invoice-audit/{id}` (module `sales-invoice`, "Invoice audit history"; a page-grant or read-only refusal; the service's company-administrator 403 is not audited) and `GET /invoice-credits/{id}/json` (module `invoice-credits`, "Credit memo data download"). `invoice-data-download-audit.spec.ts` checks the markers.
- Invoice numbers are given at posting (owner, 2026-12-17; replaces the RON-355 rule that the earliest-created draft keeps the number): a draft has `invoice_no` and `series_number` null and a `DRAFT-<uuid>` placeholder in the required `receipt_no` (`utils/draft-invoice-number.ts`); never show or print the placeholder. `postWithinTransaction` takes the next number under the series lock, so the sequence follows the posting time. `salesInvoices.create` with `saveAsDraft: true` (the web) saves a draft; without it (the mobile app) it still creates and posts in one transaction. A draft saved with a number before this rule shows no number, and the next posting in that series uses the lowest number such a draft holds (`draft-number-reuse.ts`), so the series has no gap (`invoice-number-at-posting.e2e-spec.ts`). Buyer links and the printed QR do not expire (owner, 2026-12-17; `BUYER_LINK_TTL_MS` and `PRINTED_QR_YEARS` are 100 years).
- Web credit memos have no separate approval (owner, 2026-12-17): `invoiceCredits.issueCreditMemo` (`POST /invoice-credits/issue`) runs the request, approval record and posting in one transaction, so a refusal leaves no memo, and the same `requestId` answers the same memo. `invoiceCredits.creditMemoSource` (`GET /invoice-credits/source`, read-only) answers the seller, buyer and reference the memo will print (`readOriginalInvoiceIdentity`, shared with posting). Both are marked `SetMetadata(AUDIT_PAGE_DENIAL, …)` (module `invoice-credits`, entity "Credit memo"; `credit-issue.e2e-spec.ts`). The mobile app uses `issue` too (RON-406). The separate approve, reject and post routes stay for memos requested earlier; no client sends the separate request now.
- Saved invoice PDFs (RON-421, RON-422): a saved PDF and the preview choose the series through `document-archive/issuing-series.ts`; a branch never prints the head office's range or permit, and a draft shows the series its posting will use, with no QR. Every failed saved PDF sets `job.failure` (the step and a fixed reason), logged and stored in `last_error_code`; a new renderer error gets a code through `markInvoicePdfFailure`, and its message is never logged. `POST /accounting/documents/:id/retry` skips the automatic waiting time, never the lock. Only one backend per database runs with `BACKGROUND_JOBS_ENABLED=true`. The invoice footer prints three things only: the loose-leaf permit number, its date issued and the approved series (owner, 2026-12-17). The e-invoice permit and the valid-until dates stay stored and in each snapshot, never printed; issued PDFs are not made again.
- `totals-preview` also answers the optional `salesSummary` and line `benefit` (RON-419), from the existing calculation and for the preview only: never write them.
- The invoice answer's existing `offlineCreatedAt` is the phone's unverified capture time (`null` for an invoice made online). It is shown beside `postedAt` (owner, 2026-12-17), never used to number or reorder invoices (`invoice-created-posted-times.e2e-spec.ts`).
- DLV-5, CRD-9 (parity round 2): `einvoiceFunctional.getBuyerShare` (`GET /einvoice/buyer-shares/:invoiceId/:shareId`, module `sales-invoice`, entity "Buyer invoice share") and `invoiceCredits.creditMemoTemplatePreview` (`GET /adjustment-documents/credit-memo-template.pdf`, module `invoice-credits`, entity "Credit memo template") audit a page-grant refusal with `SetMetadata(AUDIT_PAGE_DENIAL, …)`. `parity-round2-audit.spec.ts` checks the markers; the public buyer routes stay unmarked.
- `einvoiceFunctional.printedInvoiceQr` (`GET /einvoice/printed-qr/:id`, module `sales-invoice`, entity "Printed invoice QR", `/accounting/sales-invoice`) returns the signed public address printed on an issued invoice for the register's side panel, or `null` (draft, voided, paper, or no strong signing key): the staff QR is shown then. Never make `/accounting/sales-invoice/scan/:id` public: its ids are sequential. A recorded buyer opening (`recordBuyerDocumentAccess`) publishes `sales-invoices` on `RealtimeBusService` (importing `RealtimeService` there breaks the specs that load this service), so the delivery history updates live.
- COL-1: `PaymentsController` mounts only `payments.create` (`POST /payments`, contract via `@repo/contracts/payments-contract`, prefixed `/v1` like `v1Contract`), marked `@AuditPageDenial({ module: "payments", entityName: "Collection" })` behind `@RequireAnyPage("/accounting/sales-invoice")`; it requires write authority and a concrete branch (`requireCompanyBranchScope`), checks the invoice's branch (`assertRecordBranch`) and takes the receiver from the session. COL-2 adds `payments.list` ("Collection history"; only collections on invoices in the workspace's branch) and `payments.get` ("Collection receipt"; a receipt not tied to an invoice is 404) with the same guards. The other payments routes stay unmounted (`docs/collections-scope.md`).
- SET-17: `POST /taxpayer-export` (`TaxpayerExportController.download`) is marked `SetMetadata(AUDIT_PAGE_DENIAL, { module: "taxpayer-export", entityName: "Taxpayer data export" })` (an existing spec stubs the controller's imports): a page-grant or read-only refusal is audited; the service's administrator and All branches 403s are unchanged. The BIR officer export stays unmarked. SUP-1 and SUP-2 add no marker: the support and service-notice routes declare no page requirement, so the guard has no page refusal to audit.
- RON-340: `POST /einvoice/offline-number-reservations` and `GET /einvoice/offline-number-reservations` (`OfflineNumberReservationController`) answer the unchanged offline gate 409 unless `OFFLINE_NUMBER_RESERVATION_ENABLED=true`. Both use the invoice page grants (`/accounting/sales-invoice`, `/accounting/sales-invoice-official-receipt`) and are marked `SetMetadata(AUDIT_PAGE_DENIAL, …)` (module `offline-numbers`, entities "Offline number reservation" / "Offline number reservations"). A reservation needs write authority and a concrete branch, is 20 numbers carved from the online counter under its row lock, and is bound to user, branch, device and `requestId` by its `audit_logs` row (written in the same transaction). With the flag on, online numbering skips reserved numbers (`firstUnreservedNumber`). `POST /einvoice/offline-blocks` stays gated.
- RON-342: `POST /einvoice/offline-issued-invoices` (`syncOfflineIssuedInvoice`, same controller) records an invoice a phone already issued offline with a reserved number; same flag, gate, page grants and `SetMetadata(AUDIT_PAGE_DENIAL, …)` (module `offline-numbers`, entity "Offline issued invoice"). The number must be unused in a block whose reservation audit row names this user, device and branch, and must print with the prefix and digits stored there. The invoice is created as a draft (`CreateInvoiceOptions.offlineIssue` hooks claim the number and write provenance in the creation transaction; transaction number `OFFLINE-ISSUE-<operationId>`, recorded once) with the printed date, then posted; a refused posting leaves the numbered draft for review. With the flag on, `postWithinTransaction` lets only these records past the offline gate and keeps their printed date; `update` stays gated. Audit rows (module `offline-numbers`): "Offline issued invoice" (`create`, device clock marked untrusted), "Offline issued invoice review" (`update`: totals or date mismatch, posting failed), "Offline issued number refused" (`void`: binds a refused number to its operation).
- Scope every query by the resolved actor's company and branch (`company-branch-scope.ts`, `workspace-sql.ts`, `actor-policy.ts`). Never trust a company, branch or user ID taken from the body or headers alone (P02).
- Anonymous access (`@AllowAnonymous()` from `@thallesp/nestjs-better-auth`) is only for endpoints that are public today (buyer links, health, sign-in flows). Do not add new public endpoints without the ticket saying so.
- Resend webhook (owner, 2026-12-19): `POST /api/v1/webhooks/resend` (`email-events` module) is public but reads only a body whose Svix signature matches `RESEND_WEBHOOK_SECRET` (unset: 404). `express.json` keeps the raw bytes only for requests with an `svix-signature` header. Each event about a buyer invoice email is an `audit_logs` row (protocol `buyer-invoice-provider-event-v1`, keyed by the SMTP attempt's event ID, once per `svix-id`); the register's `buyerEmailProviderStatus` reads them for the latest sent attempt. Never log the payload (it holds the buyer's address).

## Accounting invariants

- Money stays a decimal string; totals use `@repo/contracts/invoice-calculation` (P05).
- Business dates use `common/dates/philippine-business-date.ts` (P06).
- Official numbers are allocated by the backend service, never accepted from the client (P07).
- Idempotent writes go through the existing `IdempotencyInterceptor` (P09).

## Configuration and middleware

- New env keys go in `config/env.config.ts`, appended in ticket order, with a default equal to today's behaviour, and in `docs/DOMAIN-MODEL.md`.
- The middleware order in `bootstrap.ts` / `app.config.ts` is binding (`docs/DOMAIN-MODEL.md`). Insert at the named slot only, register only when its flag is on, never move existing middleware.

## API Versioning

- Versioned feature modules live under `modules/v1/`. API prefix: `/api/v1/`.
- Contracts are exported per version from `config/api-versions.config.ts` (`v1`).

## Testing

- Unit tests: `*.spec.ts` next to the file being tested (Jest, `rootDir: src`). Use `@nestjs/testing` where you need the DI container.
- Integration tests: `test/*.e2e-spec.ts` (`pnpm --filter @repo/backend test:e2e`). Run them only against a disposable database, never the configured one.
- A test that imports a new `@repo/contracts/<sub-path>` may need a `moduleNameMapper` entry in `apps/backend/package.json`.
- Never edit an existing spec to make your change pass.

## Global Providers (in `app.module.ts`)

```typescript
providers: [
	{ provide: APP_GUARD, useClass: FreshActorGuard },
	{ provide: APP_PIPE, useClass: ZodValidationPipe },
	{ provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: CollectionRealtimeInterceptor },
	{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
	{ provide: APP_FILTER, useClass: HttpExceptionFilter },
]
```

Do not reorder or replace these.
