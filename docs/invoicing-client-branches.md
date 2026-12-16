# Invoicing client accounts and branch workspaces

Each seller is an independent company with its own legal identity, branches and invoice register. Dashboard, Invoice and Credit Memo remain at the top level of the sidebar. The expandable Setup menu contains Company Profile, Invoice Setup, Tax Settings, Branch & Numbering, Terminals, Customers, Products and Services, and User Management, filtered by the user's existing access. The older Invoice Template destination remains available through search and saved links.

| Account                                    | Company selection                                                                               | Branches                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Administrator of an active accounting firm | Home company or a directly managed active business client                                       | All active branches of the selected seller, or one selected branch |
| Administrator of an ordinary business      | Home company                                                                                    | All active home branches, or one selected branch                   |
| Staff, including staff employed by a firm  | Home company                                                                                    | One active assigned branch                                         |
| Explicit platform administrator            | Authorized companies, including directly managed active firms and their active business clients | Within the selected company                                        |

A firm administrator selects the seller first, then a branch. The directory counts invoices across all statuses for each authorized seller and totals the home company and active clients. The invoice register, saved PDFs and issuing configuration use the selected seller. Firm selection gives no company creation, client membership, archive or deletion permissions. Platform access requires the server-side `PLATFORM_ADMIN_USER_IDS` allowlist. Entering a nested seller does not create direct ownership for platform lifecycle actions.

The session stores the company selection. Branch selection is tab-local. The API validates `x-workspace-branch-id` against fresh company and branch authority. Administrators can read across the selected company's branches. Issuing an invoice requires a concrete branch. Offline data is scoped by user, company and branch. Changing a staff assignment invalidates their sessions. Old memberships and saved foreign selections do not grant ordinary accounts cross-company access.

Without a valid saved preference, an administrator's workspace opens the sole active branch or the unique head office. A saved **All branches** reporting choice remains selected; an ambiguous directory without a head office also stays in reporting view until a branch is chosen in the workspace. Staff always open their assigned branch. The server verifies a concrete selection before workspace pages mount. New invoices inherit that workspace branch directly, including while branch details are loading; the invoice form displays it read-only. Change the branch through **Branch workspace**, rather than choosing a second issuing branch inside the invoice. Switching workspaces closes unsaved forms and leaves saved invoices and offline drafts with their original branches.

The workspace fix passed 14 provider checks, six invoice-branch checks, 37 existing backend scope checks and web typechecking. Fresh Keystar and Quanby administrator sessions verified the head-office default, inherited invoice branch, explicit reporting choice, reload persistence and switching back to an issuing workspace. No financial requests were attempted. The broader readiness suite retains its two previously verified unrelated failures.

## Restore the original CAS portfolios

The mapping applied on 4 December 2026 covers 86 original sellers, including the two firm home companies. Keystar has 28 sellers and 253 invoices. Quanby has 58 sellers and 626 invoices. Together they account for all 879 imported invoices. The approved mapping assigns each otherwise unlinked client group to Quanby.

Run the read-only review against the completed original invoice import, using the same CAS backup. Replace the backup path and configure the database connection for `invoicing`.

```sh
keystar_id=a39c208a-1ec2-4f68-99e1-e85f72cbc59b
quanby_id=61d903f6-691a-44d1-bc63-130c144751ec
cas_backup=/path/to/backup.sql

pnpm --filter @repo/db seed:cas-client-portfolios --cas-backup "$cas_backup" --firm-id "$keystar_id" --firm-id "$quanby_id" --unlinked-firm "$quanby_id" --report-file /private/tmp/cas-portfolio-review.json
```

After reviewing the seller assignments and totals in the private report, apply the same mapping to the explicitly named database.

```sh
pnpm --filter @repo/db seed:cas-client-portfolios --cas-backup "$cas_backup" --firm-id "$keystar_id" --firm-id "$quanby_id" --unlinked-firm "$quanby_id" --report-file /private/tmp/cas-portfolio-apply.json --apply --expected-database invoicing
```

This operation uses the existing schema, restores the company type and management links, records its completion manifest and invalidates affected sessions. Repeats validate the management assignments and return the original completion evidence without reapplying it; current invoice counts come from the live directory. Seller IDs, branch ownership, invoice numbers and amounts, payments, journals and saved document evidence stay with their original records.

Imported PDFs retain their original bytes. To add the printed QR after importing a backup, run the separate [document-only QR refresh](invoice-qr-restoration.md) for each approved seller.

## Portfolio restoration verification on December 4, 2026

The approved mapping was applied to `invoicing` without a schema change. Both original firm logins were verified against every selected seller: Quanby opened 58 companies containing 626 invoices; Keystar opened 28 companies containing 253. Attempts to switch into the other firm’s portfolio were denied. A repeated apply made no further changes. Original credentials remain valid; firm administrators must sign in again after their old sessions were invalidated. Browser checks confirmed both client selectors, the branch controls, three navigation pages and portfolio totals. Representative preview and archive reads returned the correct seller, including the newly assigned Apostol Dental, ABC and QA clients.

Row counts and complete-row fingerprints matched before and after restoration across invoices, invoice lines, payments, returns, refunds, credit documents, journals, journal lines and archived transaction documents. All 879 original seller-owned invoices remain in place. No invoice was duplicated or reissued. A local PostgreSQL rehearsal verified read-only review, apply, repeat protection and refusal to overwrite later management changes. Shared workspace/auth integration checks passed 93 tests using in-memory PostgreSQL, and four backend authorization/directory suites passed 179 tests.

## Separate synthetic demo seed

For the seven-account demo on an already configured invoicing database, run the explicit demo seed.

```sh
pnpm --filter @repo/db seed:invoicing --credentials-file /private/tmp/quanby-invoicing-demo-accounts.json
```

The invoicing seed checks the connected database name before writing and refuses any database other than `invoicing`. It is additive: existing passwords, branch assignments, invoice serials and business records are preserved. The retired CAS seed and legacy password-reset demo commands have been removed. The current invoice import, original-account restoration and invoicing demo seed remain explicit commands; routine startup never runs them.

The seed creates two synthetic clients with two branches each, plus a platform demo account and its own company. It also configures customers, a service, tax codes, posting accounts, templates and separate branch series. North Trading Demo is VAT registered; South Services Demo is Non-VAT. Permit and registration values are explicitly synthetic, and templates identify demo invoices as test data. BIR integration stays gated.

| Login                                 | Access                                              |
| ------------------------------------- | --------------------------------------------------- |
| platform@demo.quanby.example          | Platform administrator; explicit allowlist required |
| admin@north.demo.quanby.example       | North client administrator, all North branches      |
| head-office@north.demo.quanby.example | North Head Office staff                             |
| branch-1@north.demo.quanby.example    | North Branch staff                                  |
| admin@south.demo.quanby.example       | South client administrator, all South branches      |
| head-office@south.demo.quanby.example | South Head Office staff                             |
| branch-1@south.demo.quanby.example    | South Branch staff                                  |

Unique random passwords are delivered only to the requested private credentials file (mode `0600`); plaintext passwords are not committed or printed. Reruns preserve the original passwords. Add the returned platform user ID to `PLATFORM_ADMIN_USER_IDS` in both backend and web server environments, then restart those processes. Keep demo accounts separate from real client registrations and remove their platform allowlist entry when no longer needed.

## Verification on December 3, 2026

The schema was applied to the verified `invoicing` database (124 tables), and all seven demo accounts signed in through the real API. Forty-seven live read-only checks passed for branch directories, invoice lists, manual/offline reads, reports and cross-client restrictions. Browser checks covered administrator switching, fixed staff workspaces, Team permissions, explicit issuing-branch selection and mobile layout. The repeat seed preserved passwords, assignments and counters. No financial test invoices were posted.

Backend access checks passed 466 tests; authentication passed 25 tests with four optional database checks skipped, and first-sign-in checks passed all three cases. Database tests passed 114 with 25 optional checks skipped. The changed frontend test files passed 254 checks with one optional check skipped. Backend build and backend/web/contracts type checks passed.

Broader legacy suites retain four unrelated assertion failures: two supplier contract fixtures omit the existing required company ID, and two invoice-readiness assertions expect an older setup-error message and omit the existing `ownBilling: false` default. The new branch, proxy, offline and Team checks pass; these legacy failures do not change the active invoicing route catalog.

## Branch approval

A new branch, and any change to an approved branch's registration (name, address, TIN suffix, RDO), is a request that an applicant reviewer decides. `BRANCH_APPROVAL_REQUIRED=false` restores direct saves.

- The company administrator sends the request from Branch & Numbering with the branch's BIR Form 2303. Proof of BIR notification and the branch's PTI document are optional, and the reviewer sees "Not provided" when they are missing (owner decision, 2026-12-16).
- The administrator can edit or cancel a request while it waits for review (owner decision, 2026-12-17). An edit keeps its place in the queue, raises the request's version, so a reviewer who opened the earlier one must reload before deciding, and is in the audit trail.
- Requests live in `gam_page_collections` (`branch-requests-v1`). The `branches` row is written only on approval, so nothing can select or issue from an unapproved branch.
- Every company has its main branch (`000`) automatically: `ensureHeadOffice` creates it from the Company Profile when the application is approved, when the profile is saved, or when an administrator first opens a workspace that lacks it. It follows later Company Profile changes unless the branch itself was edited. There is no "Add head office" button.
- The branches table lists open requests beside the branches, with a status.
- `POST /einvoice/branches` and `POST /workspace-data/branches` answer 409 for anything that needs a request, including from the mobile app.
- Reviewers decide at `/accounting/onboarding-applications/branches`. Nobody decides their own request. Each step is in the audit trail, and the client is emailed after a decision.

## Branch invoice numbers

The head office and each branch have their own independent invoice series (RR 18-2012), so two branches can both use 1 to 50,000. Ranges may not overlap only inside one branch. The database keeps an invoice number unique per company, branch and invoice type. `sales_invoice.receipt_no` is unique across the company, so for a branch it is saved as the branch code plus the number (`002-000001`); `invoice_no` is always the official printed number.
