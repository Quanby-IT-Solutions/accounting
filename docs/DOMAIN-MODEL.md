# DOMAIN-MODEL — Q-Invoicing mobile app

Names here are binding for every mobile ticket. Server table names are taken from `packages/db/src/schema.ts`. If a ticket needs a name not listed here, add it here in the same PR first.

## Glossary
| Term | Meaning |
|---|---|
| **Workspace context** | The tuple *(environment, user, company, branch)*. `branch` is a branch ID or `all`. It is sent as `x-workspace-user-id`, `x-workspace-company-id` and `x-workspace-branch-id` (P02). |
| **Context generation** | A local counter that increases on every company or branch switch, sign-out, or resume after more than 60 s away (WSP-4). A response tagged with an older generation is discarded (P03). |
| **Seller** | The company invoices are issued for. A firm administrator picks it from client workspaces; everyone else uses their home company. |
| **Issuing branch** | A concrete branch. Required to create, post, credit or record downtime evidence. |
| **Reporting context** | `branch = all`. Read and report only; it can never issue (P04). |
| **Page grant** | A route path the server allows, such as `/accounting/sales-invoice`, read from `GET /workspace-data/route-access` → `allowedRoutes`. |
| **Read-only workspace** | Session flag `isReadOnlyWorkspace`. Reads are allowed; mutations, uploads and retries are hidden. |
| **Workspace role** | Session `workspaceRole` (`administrator`, `accountant`, `null`) and home `isAdmin`. Used only to decide what to show. |
| **Firm administrator** | Session `isFirmAdmin`. May switch seller within the authorized portfolio. |
| **Capability key** | Mobile vocabulary `module.submodule.action`, computed from the server facts above (see the next section). It only drives the UI; the server always rechecks. |
| **Setup readiness** | `GET /setup/state`: onboarding steps (Company → Tax → Invoice Template) and operational readiness, as separate states (F2). |
| **Invoice** | Row in `sales_invoice` with lines in `sales_invoice_line`. Its *source* is one of: system-issued electronic, draft, historical import, or paper/manual. |
| **Posted invoice** | An invoice with a server-allocated official number and issue date. Only this source can be credited, delivered or (later) collected. |
| **Document version** | Archived PDF in `transaction_documents`, read through `/accounting/documents`. Its preparation status is `pending`, `ready` or `failed` (P13). |
| **Buyer link** | Expiring bearer token in `buyer_invoice_links` (7 days). Separate from the staff QR. |
| **Authenticated scan** | A staff QR that opens `/accounting/sales-invoice/scan/[id]` and still needs a session, company and branch (M28). |
| **Delivery event** | Row in `invoice_delivery_events`: `pending`, `failed`, `unknown` or `smtp_accepted` (the server's wire value for SMTP accepted is `sent`; DLV-2 shows it as "SMTP accepted"). SMTP accepted is not proof of delivery. |
| **Credit memo** | A sales return or price reduction (`sales_returns`, `adjustment_documents`): `requested` → `approved` or `rejected` → `posted`. |
| **Linked refund** | `refund_transactions` for a posted memo. Capped by the credit and the actual refundable tender; it excludes CWT. |
| **Collection** | Payment against a charge invoice (`sales_payments`). **Gated (COL epic).** |
| **Offline lease** | The prepared setup snapshot from `GET /offline/context` (mobile reads it through `GET /offline/prepare`, OFF-1, which adds the invoice write grant and a concrete branch). Valid for 24 h or until the session expires, whichever is earlier (M24). |
| **Offline draft** | A locally captured sales draft with its operation UUID and OFF reference. It is never issued on the device. |
| **Operation UUID** | Client-generated idempotency ID, persisted with its exact payload **before** dispatch (P09). |
| **OFF reference** | `OFF-YYYYMMDD-HHmmssSSS-<operation UUID>`, fixed once generated. |
| **Unknown outcome** | A write whose response was lost. The UI keeps the entered values and any returned record ID, refreshes and reconciles before any retry (P08). |
| **Golden fixture** | A server-exported input/expected-output case for calculations (FND-5). |
| **Paper record** | Report-only evidence of a paper original during downtime, kept in the paper register `downtime_paper_invoices` (OFF-8: `POST /einvoice/downtime-paper-invoices` writes that table; `looseleaf_source_documents` holds journal source documents and is not written). It creates no sale, VAT, payment or buyer token. |
| **Offline number block** | Historical `offline_number_blocks` / `offline_number_usage` facts. New reservations stay gated. |

## Permission-key convention (capability keys)
A key is **granted in the UI** when every server fact in its row is true. Server endpoints always re-verify. "write" means a page grant **and** `isReadOnlyWorkspace = false`.

| Capability key | Server facts | Used by |
|---|---|---|
| `dashboard.report.view` | grant `/dashboard` (route-access always includes it, `normalizeAllowedRoutes`; the report itself, `GET /invoice-reports`, is checked by the server against `/accounting/sales-invoice`, and a refusal is audited) | DSH-1, DSH-2 |
| `account.profile.manage` | grant `/account` | ACC-5, ACC-6, ACC-7 |
| `workspace.company.switch` | `isFirmAdmin` and grant `/accounting/client-workspaces` (the account-level chooser, which `isRouteAllowedByUser` always allows; `route-access` never lists it) | WSP-1 |
| `workspace.branch.select` | an authenticated workspace; staff are fixed to their assigned branch | WSP-1 |
| `invoice.register.view` | grant `/accounting/sales-invoice` (the register itself, `salesInvoices.list` with `limit`, is checked by the server against `/accounting/sales-invoice` or `/accounting/credit-memo`, and a refusal is audited; the unpaged list stays a shared read). Saved PDFs (`/accounting/documents`, its `/content`) are checked against `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`, and a refusal is audited (`module document-archive`). A scanned QR is checked with `salesInvoices.scanLookup` (`GET /sales-invoice-official-receipt/invoices/{id}/scan`, DLV-3): it requires `/accounting/sales-invoice` and the invoice in the account's company and branch scope, and a refusal is audited (`module sales-invoice`, entity "Sales invoice scan"). The invoice data downloads (INV-15), `GET /invoice-json/{id}` and `/sales-data`, are checked against `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` and need a posted, non-historical invoice (409 when its saved data needs review); a refusal is audited (`module document-archive`, entity "Invoice data download"). The BIR preview exports under `/invoice-json/{id}/eis-preview` stay gated (REL-1). | INV-1, INV-2, DLV-3, INV-15 |
| `invoice.draft.write` | write on `/accounting/sales-invoice` and a concrete branch; create and post are also disabled until `GET /setup/state` says the seller is ready (WSP-3). Setup skip and finish need administrator authority and `/accounting/company-profile`; refusals are audited (`module setup`). Offline preparation (`GET /offline/prepare`, OFF-1) needs write on `/accounting/sales-invoice` and a concrete branch: a missing grant or a read-only account answers 403 and is audited (`module sales-invoice`, entity "Offline preparation"); "All branches" answers 409. A refused offline draft sync (`POST /offline/sync`: no invoice page, or another company workspace) is audited (`module sales-invoice`, entity "Offline draft sync"; reason `other_workspace` for the company mismatch, OFF-2) | WSP-3, INV-4, INV-5, INV-9 to INV-14, OFF-1 to OFF-4 |
| `invoice.post.write` | `invoice.draft.write` (the server rechecks scope, series and readiness) | INV-6, INV-7, INV-8 |
| `invoice.document.retry` | write on `/accounting/sales-invoice` | INV-3 |
| `invoice.audit.download` | write on `/accounting/sales-invoice` and administrator authority (the server's rule for `POST /invoice-audit/{id}`, INV-15: the invoice grant, accounting write authority, company administrator and not a viewer workspace; the web shows it to administrators outside a read-only workspace). An export, not a change: sent without an `Idempotency-Key`. A page-grant or read-only refusal is audited (`module sales-invoice`, entity "Invoice audit history") | INV-15 |
| `invoice.delivery.send` | write on `/accounting/sales-invoice` (a refused buyer-link creation, `einvoiceFunctional.createBuyerLink`, is audited: `module sales-invoice`, entity "Buyer invoice link"; a refused email, `sendToBuyer`, entity "Buyer invoice email", and history read, `buyerDeliveryHistory`, entity "Buyer delivery history", are audited the same way, DLV-2) | DLV-1, DLV-2 |
| `credit.memo.view` | either invoice grant, `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` (the server checks the credit histories and memo PDF, `invoiceCredits.listCreditMemos`, `listRefunds`, `creditMemoPdf`, against `/accounting/sales-invoice`, which `isRouteAllowedByUser` opens for either; the web opens its Credit Memo page the same way; the `/accounting/credit-memo` grant alone opens nothing). A refusal of those three reads is audited (`module invoice-credits`). The same rule opens a posted memo's JSON (`GET /invoice-credits/{id}/json`, CRD-7; 404 before posting, 409 when its saved data needs review); a refusal is audited (`module invoice-credits`, entity "Credit memo data download") | CRD-1, CRD-7 |
| `credit.memo.request` | write on either invoice grant, `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` (the server's rule: `invoiceCredits.requestCreditMemo` needs accounting write authority and `/accounting/sales-invoice`, which `isRouteAllowedByUser` opens for either; the `/accounting/credit-memo` grant alone opens nothing). A refused request is audited (`module invoice-credits`) | CRD-2 |
| `credit.memo.approve` | write on either invoice grant, `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` (the server's rule: `invoiceCredits.approveCreditMemo` and `rejectCreditMemo` need accounting write authority and `/accounting/sales-invoice`; the `/accounting/credit-memo` grant alone opens nothing). No separate person is enforced today. A refused approval or rejection is audited (`module invoice-credits`) | CRD-3 |
| `credit.memo.post` | write on either invoice grant, `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` (the server's rule: `invoiceCredits.postCreditMemo` needs accounting write authority and `/accounting/sales-invoice`; the `/accounting/credit-memo` grant alone opens nothing). A refused post is audited (`module invoice-credits`) | CRD-4 |
| `credit.refund.manage` | write on either invoice grant, `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt` (the server's rule: `invoiceCredits.requestRefund` needs accounting write authority and `/accounting/sales-invoice`; the `/accounting/credit-memo` grant alone opens nothing). The refund cap comes from `invoiceCredits.refundableBalance` (read, CRD-5). `approveRefund`, `rejectRefund` and `postRefund` follow the same rule (CRD-6). A refused request, cap read, approval, rejection or post is audited (`module invoice-credits`) | CRD-5, CRD-6 |
| `setup.company.manage` | write on `/accounting/company-profile`; the company save also needs administrator authority (server), and every refusal is audited (`module setup`, `Company profile`) | SET-1, SET-2 |
| `setup.invoice.manage` | write on `/accounting/invoice-setup` (template via `/accounting/receipt-template`) | SET-3 |
| `setup.tax.manage` | write on `/accounting/tax-configuration` | SET-4 |
| `setup.branch.manage` | administrator authority (`workspaceRole = administrator`, or home `isAdmin` in the home company) and write on `/accounting/company-profile` (the grant the server checks on branch saves) | SET-5 |
| `setup.terminal.manage` | write on `/accounting/pos-terminals` | SET-6 |
| `setup.customer.manage` | write on `/accounting/customers` | SET-7 |
| `setup.catalog.manage` | write on `/accounting/products-services` | SET-8, INV-11 (inline create) |
| `setup.user.manage` | write on `/accounting/user-management` and administrator authority | SET-9, SET-10 |
| `downtime.manual.view` | grant `/accounting/manual-invoices` or `/accounting/sales-invoice` (the server's rule for `GET /einvoice/manual-invoices`; OFF-5 aligned it) | OFF-5 |
| `downtime.numbers.view` | grant `/accounting/sales-invoice` (the server's rule for `GET /einvoice/offline-blocks`; the `/accounting/offline-official-numbers` grant alone opens nothing there, OFF-6). Read-only: `POST /einvoice/offline-blocks` stays gated (409). A refusal is audited (`module offline-reconciliation`, "Offline number blocks") | OFF-6 |
| `downtime.reconciliation.view` | grant `/accounting/sales-invoice` or `/accounting/offline-reconciliation` (the server's rule for `GET /einvoice/offline-reconciliation`, OFF-6). Assigned-branch staff get only their branch's offline invoices and the notices of those invoices; administrators keep the company-wide result. The notice PDF follows the same scope (another branch's notice is 404). Refusals are audited (`module offline-reconciliation`, "Offline reconciliation", "Offline sync adjustment notice") | OFF-6 |
| `downtime.report.view` | grant `/accounting/reports/invoices-issued-during-downtime`, `/accounting/sales-invoice` or `/accounting/manual-invoices` (the server's `REPORT_PAGES` for `GET /einvoice/downtime-invoices` and its export, OFF-7). Assigned-branch staff (not administrator, branch set) get only their branch's offline and legacy manual invoices and no paper register rows; administrators and unassigned accounts keep the company-wide result. The export uses the same scope and filters. Refusals are audited (`module manual-invoices`, "Downtime invoice report", "Downtime report export") | OFF-7 |
| `downtime.paper.record` | write on `/accounting/reports/invoices-issued-during-downtime`, `/accounting/sales-invoice` or `/accounting/manual-invoices` (the server's `REPORT_PAGES` for `POST /einvoice/downtime-paper-invoices`, plus accounting write authority and not a viewer workspace, OFF-8). Any workspace, All branches included: the register has no branch. The same booklet serial and facts return the kept record; changed facts, or a serial with a legacy manual invoice, are 409. Refusals are audited (`module manual-invoices`, "Downtime paper record") | OFF-8 |
| `collection.payment.record` | write on `/accounting/sales-invoice` or `/accounting/sales-invoice-official-receipt`, in a concrete branch (the server's rule for `POST /payments`, COL-1): accounting write authority, not a viewer workspace, not "All branches" (P04), and the invoice in the actor's company and branch. COL-2: the same rule opens `payments.list` (one invoice's collections, only invoices in the workspace's branch) and `payments.get`, and the receipt PDFs come from the archive (`paymentId`, kind `payment-receipt`). Scope in `docs/collections-scope.md`. Refusals are audited (`module payments`: "Collection", "Collection history", "Collection receipt") | COL-1, COL-2 |
| `setup.taxpayer.export` | write on `/accounting/sales-invoice` and administrator authority (the server's rule for `POST /taxpayer-export`, SET-17: `@RequireAnyPage("/accounting/sales-invoice")`, accounting write authority, a company administrator who is not a viewer, in the **All branches** workspace; a firm administrator outside their home company only as a client-workspace administrator). The web shows the page to a session administrator with the `/accounting/taxpayer-export` grant; that grant alone opens nothing on the server, so the key follows the server (grant mismatch, standing decision). In a concrete branch the screen offers "Switch to All branches" instead of the downloads. An export, not a change: sent without an `Idempotency-Key`; the response's `X-Export-Sha256` is checked against the bytes before anything is shared. A page-grant or read-only refusal is audited (`module taxpayer-export`, entity "Taxpayer data export"); the service's administrator or branch 403 is not. Support (`/accounting/support-tickets`) and Service Notices (`/accounting/service-notices`) need no key: `isRouteAllowedByUser` always opens them, and what an account may do there comes from the server's answer (`canSubmit`, `canResolve`), SUP-1, SUP-2 | SET-17 |

Viewing a setup screen read-only needs only its page grant. Every audited denial is logged by the server (P15). The app only shows the denied state.

## Entities and relationships
```
User ──* company_workspace_memberships *── Company ──* Branch ──* branch_document_series
 │                                            │          └─* pos_terminals
 ├─* user_page_access (page grants)           ├─* customers, products_services, tax_configurations
 ├─1 user_esigns                              ├─1 receipt_templates, company_onboarding_progress
 └─* security_events                          └─* sales_invoice ──* sales_invoice_line
                                                    ├─* transaction_documents (versions)
                                                    ├─* buyer_invoice_links, invoice_delivery_events
                                                    ├─* sales_returns ──* refund_transactions
                                                    └─* sales_payments (collections: gated)

Mobile device (local, SQLCipher):
LocalDatabase(env,user) ──* cache_entry(context)  ──* offline_draft ──1 operation_record
                        └─1 prepared_snapshot(context, lease)
```

## Mobile local tables (new, client-side only)
| Table | Columns | Lifecycle |
|---|---|---|
| `cache_entry` | `id`, `env`, `user_id`, `company_id`, `branch_id` (`all` allowed), `context_generation`, `resource`, `payload_json`, `fetched_at`, `expires_at?` | Written by read screens. Purged on switch, sign-out or access loss for that context (WSP-2). |
| `prepared_snapshot` | `id`, `env`, `user_id`, `company_id`, `branch_id`, `revision`, `lease_expires_at`, `snapshot_json` | From `GET /offline/context` (OFF-1). Deleted when it expires or the user signs out. |
| `offline_draft` | `id`, `env`, `user_id`, `company_id`, `branch_id`, `off_reference`, `operation_uuid`, `captured_at_device`, `payload_json`, `payload_hash`, `status`, `server_record_id?`, `server_serial?`, `last_error?` | OFF-2 and OFF-3. Never relabelled to another context (P03). `captured_at_device` is UTC epoch milliseconds, so the OFF reference and the sync's `createdAt` can be rebuilt exactly (OFF-2). At sign-out, unsynced rows (status not `synced` or `discarded`) are kept for their user by default ("Keep for me": the cache, `operation_record`, `prepared_snapshot` and PDFs are purged; the database and its key stay; a row left `syncing` becomes `unconfirmed`), or deleted with the database after "Discard" is confirmed twice (OFF-4, PRD D3). |
| `operation_record` | `operation_uuid`, `kind`, `context_json`, `payload_json`, `payload_hash`, `state`, `replay_safe`, `server_record_id?`, `created_at`, `last_attempt_at?` | Persisted before dispatch (P09). `replay_safe` comes from the write register (WSP-3). The first consumer is INV-6. |

## Server tables referenced
These columns are taken from `packages/db/src/schema.ts` at `1047cb56`, and `?` marks a nullable column. The mobile app reaches them **only through the endpoints named in each ticket**; it never connects to the database. Backend tickets use these names exactly.

| Table | Columns |
|---|---|
| `adjustment_documents` | `id`, `company_id`, `branch_id?`, `terminal_id?`, `document_no`, `series_code?`, `series_no?`, `series_scope?`, `document_type`, `source_module`, `source_record_id`, `original_sales_invoice_id`, `original_document_no`, `original_snapshot`, `adjustment_snapshot`, `canonical_journal_entry_id?`, `corrects_adjustment_document_id?`, `issued_by_id?`, `issued_at`, `last_printed_at?`, `last_exported_at?`, `print_count`, `created_at` |
| `branch_document_series` | `id`, `company_id`, `branch_code`, `document_type`, `prefix`, `start_no`, `next_no`, `end_no`, `is_active`, `created_at`, `updated_at`, `atp_no?`, `ptu_no?`, `branch_id?` (the last three are migrated columns that `schema.ts` does not declare; raw SQL only) |
| `branches` | `id`, `company_id`, `code`, `name`, `branch_type?`, `address`, `rdo_code`, `permit_to_use_no`, `contact_email?`, `contact_phone?`, `notes?`, `is_head_office`, `is_active`, `status`, `created_at`, `updated_at`, `series_code?`, `tin_branch_suffix?` (migrated columns that `schema.ts` does not declare; raw SQL only) |
| `buyer_invoice_links` | `id`, `company_id`, `sales_invoice_id`, `token_hash`, `expires_at`, `created_at` |
| `companies` | `id`, `legal_name`, `trade_name`, `managing_firm_company_id?`, `workspace_type`, `workspace_status`, `logo_url?`, `logo_alt?`, `profile_accent_color`, `tin`, `branch_code`, `tin_issuance_date?`, `registering_office?`, `rdo_code`, `bir_certificate_of_registration_no`, `ptu_accreditation_no`, `business_style?`, `business_address`, `zip_code`, `registered_email`, `registered_phone`, `business_tax_regime`, `vat_taxpayer_classification`, `tax_relief`, `tax_relief_details?`, `taxpayer_type?`, `psic_code?`, `business_registration_category?`, `business_registration_date?`, `registered_tax_types`, `software_name`, `software_version`, `pos_supplier_name?`, `pos_supplier_tin?`, `pos_supplier_address?`, `pos_supplier_accreditation_no?`, `pos_supplier_accreditation_issued_at?`, `pos_supplier_accreditation_valid_until?`, `compliance_notes?`, `issuing_scope`, `invoice_strategy`, `invoice_number_digits`, `dti_psic_descriptor?`, `default_goods_invoice_title?`, `default_services_invoice_title?`, `status`, `created_by_id?`, `accounts_initialized_at?`, `tax_codes_initialized_at?`, `setup_completed_at?`, `setup_completed_by_id?`, `created_at`, `updated_at` |
| `company_onboarding_progress` | `company_id`, `skipped_steps`, `finished_at?`, `updated_by_id?`, `created_at`, `updated_at` |
| `customers` | `id`, `company_id`, `customer_no`, `type`, `name`, `tin`, `email`, `phone`, `address`, `credit_limit`, `ar_status`, `is_protected`, `is_active`, `status?`, `notes?`, `created_at`, `updated_at` |
| `document_series` | `id`, `company_id`, `branch_id?`, `terminal_id?`, `document_type`, `document_title?`, `prefix`, `start_no`, `next_no`, `end_no`, `atp_no?`, `atp_issued_at?`, `loose_leaf_permit_no?`, `loose_leaf_permit_issued_at?`, `ptu_no?`, `date_issued?`, `is_vat`, `is_primary`, `status`, `is_active`, `notes?`, `created_at`, `updated_at` |
| `invoice_delivery_events` | `id`, `company_id`, `sales_invoice_id`, `status`, `occurred_at` |
| `looseleaf_source_documents` | `id`, `company_id`, `branch_id?`, `document_type`, `journal_kind`, `document_date`, `party_tin?`, `party_name`, `party_address?`, `invoice_no?`, `reference_no`, `source_module?`, `source_record_id?`, `posting_status`, `canonical_journal_entry_id?`, `reversal_of_id?`, `description`, `tax_treatment`, `gross_amount`, `vat_rate`, `created_by_id?`, `created_at`, `updated_at` |
| `downtime_paper_invoices` | `id`, `company_id`, `booklet_serial`, `issued_at`, `device_id?`, `user_id?`, `user_name?`, `customer_name?`, `customer_tin?`, `details?`, `vatable_amount`, `vat_amount`, `exempt_amount`, `zero_rated_amount`, `total_amount`, `status`, `created_at` (migration-owned paper register, unique per company and booklet serial, no branch column; read through the downtime report and the source-record copy; OFF-7: a branch-scoped caller of the report gets none of it. OFF-5 lists it: the register M25 shows is this table, not `looseleaf_source_documents`, which holds journal source documents) |
| `offline_number_blocks` | `id`, `company_id`, `branch_code`, `device_id`, `document_type`, `prefix`, `start_no`, `end_no`, `next_no`, `created_at` |
| `offline_number_usage` | `id`, `block_id`, `number_value`, `status`, `sales_invoice_id?` |
| `offline_sync_adjustment_notices` | `id`, `company_id`, `document_no`, `document_name`, `sales_invoice_id?`, `idempotency_key`, `provisional_number`, `final_number?`, `offline_created_at`, `synced_at`, `reason`, `device_id`, `user_id?`, `user_name?`, `outcome`, `created_at` (no branch column: OFF-6 scopes it through `sales_invoice_id` → `sales_invoice.branch_id`) |
| `pos_terminals` | `id`, `branch_id`, `terminal_code`, `machine_identification_no`, `serial_no`, `model`, `permit_to_use_no`, `accreditation_no`, `software_version`, `sequence_prefix?`, `sequence_start?`, `sequence_end?`, `sequence_next?`, `is_online`, `is_training_mode_disabled`, `is_active`, `status`, `notes?`, `last_synced_at?`, `created_at`, `updated_at` |
| `products_services` | `id`, `company_id`, `sku`, `barcode`, `name`, `description`, `type`, `unit`, `unit_price`, `cost`, `tax_config_id?`, `vat_inclusive`, `sales_account_id?`, `inventory_account_id?`, `cogs_account_id?`, `discountable`, `statutory_discount_classification?`, `notes?`, `status`, `created_at`, `updated_at` |
| `receipt_templates` | `id`, `company_id`, `template_type`, `brand_name`, `brand_subtitle`, `logo_url?`, `logo_alt?`, `seller_registered_name?`, `seller_tin?`, `seller_address?`, `document_title`, `accent_color`, `footer_html`, `show_vat_breakdown`, `show_draft_badge`, `created_at`, `updated_at` |
| `refund_transactions` | `id`, `sales_invoice_id`, `refund_no`, `refund_method`, `reason`, `refund_amount`, `output_vat_amount`, `processed_by_id?`, `approved_by_id?`, `reversal_journal_entry_id?`, `refunded_at`, `created_at` |
| `sales_invoice` | `id`, `company_id`, `branch_id?`, `terminal_id?`, `customer_id?`, `cashier_id?`, `record_origin`, `source_reference?`, `source_customer_name?`, `source_customer_tin?`, `source_customer_address?`, `evidence_type?`, `historical_facts_confirmed`, `historical_receivable_confirmed`, `document_number_key?`, `receipt_no`, `invoice_no?`, `document_type`, `transaction_no`, `offline_reference?`, `offline_created_at?`, `seller_vat_registration_type?`, `transaction_date`, `due_date?`, `sales_type`, `business_style?`, `terms?`, `osca_pwd_id_no?`, `beneficiary_id_type?`, `beneficiary_id_no?`, `statutory_discount_breakdown?`, `statutory_benefit_verification?`, `discount_beneficiary_name?`, `discount_beneficiary_address?`, `cardholder_signature?`, `manual_serial?` (paper invoices; added by the paper-recovery migration, read through `to_jsonb` where it may be absent), `downtime_reason?`, `downtime_from?`, `downtime_to?` (same migration; legacy manual invoices, read by `GET /einvoice/manual-invoices`), `offline_provisional_number?`, `final_number?`, `renumbered_at?`, `renumber_reason?`, `client_device_id?`, `server_received_at?`, `offline_device_created_at?`, `offline_idempotency_key?` (offline serial sync migration; read by `GET /einvoice/offline-reconciliation`, OFF-6), `status`, `notes?`, `gross_amount`, `discount_amount`, `vatable_amount`, `vat_exempt_amount`, `zero_rated_amount`, `output_vat_amount`, `net_amount`, `sc_pwd_discount`, `withholding_tax`, `additional_vat`, `amount_paid`, `balance_due`, `canonical_journal_entry_id?`, `offline_id?`, `posted_at?`, `printed_at?`, `qlegal_request_hash?`, `pdf_storage_key?`, `pdf_sha256?`, `pdf_generated_at?`, `z_reading_id?`, `locked_at?`, `created_at`, `updated_at` |
| `sales_invoice_line` | `id`, `sales_invoice_id`, `line_no`, `exclude_from_statutory_benefit`, `filing_tax_type_id?`, `filing_account_code?`, `product_service_id?`, `unit`, `description`, `quantity`, `unit_price`, `vat_inclusive`, `gross_amount`, `discount_amount`, `tax_config_id?`, `tax_type?`, `output_vat_amount`, `net_amount`, `created_at`, `updated_at` |
| `sales_payments` | `id`, `sales_invoice_id?`, `payment_method`, `amount`, `reference_no?`, `card_type?`, `bank_name?`, `ewallet_provider?`, `status`, `canonical_journal_entry_id?`, `reversal_journal_entry_id?`, `received_by_id?`, `received_at`, `created_at` |
| `sales_returns` | `id`, `sales_invoice_id`, `sales_invoice_line_id?`, `return_no`, `reason`, `quantity_sold`, `quantity_returned`, `item_condition`, `restock`, `return_amount`, `output_vat_amount`, `linked_refund_id?`, `credit_memo_ref?`, `original_journal_entry_id?`, `reversal_journal_entry_id?`, `notes?`, `processed_by_id?`, `approved_by_id?`, `returned_at`, `created_at` |
| `security_events` | `id`, `user_id?`, `event_type`, `ip_address?`, `terminal_id?`, `occurred_at`, `details` |
| `setup_checklist` | `id`, `company_id`, `company_profile_completed`, `chart_of_accounts_completed`, `tax_configuration_completed`, `document_series_completed`, `opening_trial_balance_completed`, `branch_setup_completed`, `pos_terminals_completed`, `products_services_completed`, `customers_completed`, `users_roles_completed`, `status`, `completed_at?`, `completed_by_id?`, `created_at`, `updated_at` |
| `tax_configurations` | `id`, `company_id`, `code`, `name`, `tax_type`, `rate`, `output_vat_account_id?`, `is_default`, `is_active`, `status?`, `effective_from`, `effective_to?`, `discount_vat_rule?`, `tax_notes?`, `bir_payment_tax_type_code?`, `bir_payment_atc?`, `created_at`, `updated_at` |
| `transaction_documents` | `id`, `company_id`, `invoice_id`, `payment_id?`, `kind`, `event`, `document_number`, `storage_key`, `snapshot`, `actor_id?`, `status`, `attempts`, `next_attempt_at`, `lease_token?`, `lease_until?`, `pdf_bytes?`, `pdf_sha256?`, `byte_size?`, `last_error_code?`, `created_at`, `ready_at?` |
| `two_factors` | `id`, `secret`, `backup_codes`, `verified`, `failed_verification_count`, `locked_until?`, `user_id` |
| `user_esigns` | `id`, `user_id`, `esign`, `created_at`, `updated_at` |
| `user_page_access` | `user_id`, `route_path`, `granted_by_id?`, `created_at`, `updated_at` |
| `users` | `id`, `fullname?`, `username?`, `password?`, `position?`, `role`, `profile?`, `restricted_redirect_path`, `company_id?`, `branch_id?`, `email`, `name`, `firstname?`, `lastname?`, `image?`, `phone_number?`, `address?`, `nationality?`, `birthdate?`, `gender?`, `email_verified`, `two_factor_enabled`, `last_seen?`, `is_suspended`, `failed_login_count`, `locked_at?`, `last_login_at?`, `dormant_flagged_at?`, `password_expires_at?`, `must_change_password`, `created_at`, `updated_at` |

**Backend additions in this package (no new tables, no new columns):**
- **ACC-5:** writes `users.is_suspended = true` and a `security_events` row with `event_type = account_deletion_requested`, using `details` for the reason.
- **SET-6:** adds an optional `branchId` to the terminal **request DTO**, mapped to the existing `pos_terminals.branch_id`.
- **OFF-6 and OFF-7:** add branch predicates to the downtime reads.

## Applicant onboarding

Public registration creates a credential account with no company, membership or page grants. Applicants can sign in as soon as they create their account. The reserved redirect path, `/onboarding`, keeps applicants on their own application until approval. Password applicants can start with an unverified address. Self-service email recovery for those applicants requires a previously verified address, including after approval.

The application is stored in `gam_page_collections` with module key `applicant-onboarding-v1` and the applicant's user ID as its collection key. It moves from draft to submitted, then to corrections requested or approved. Applicants can edit and submit a revised application after corrections are requested. The API checks the application version before accepting changes. Document bytes stay in private storage. The authenticated applicant can download their own files, and onboarding reviewers can download files from submitted applications.

An **Admin** signs in to `/accounting/onboarding-applications` to review submitted applications, request corrections, or approve workspace access. To provision this role, create an internal staff identity through User Management and add its immutable user ID to the backend's `ONBOARDING_ADMIN_USER_IDS` list. When set, this list determines who can review. Each listed account is confined to review and its own sign-in and password flows. An empty list disables review access. When the setting is absent, existing platform administrators retain review access.

To designate an existing Google applicant as a review-only staff identity, verify that it has a linked Google account and no password credential. Add its immutable ID to `ONBOARDING_ADMIN_USER_IDS` and set `ONBOARDING_GOOGLE_REVIEWER_IDENTITY` to the ID and verified email in `user-id:email` format. The designation requires a matching verified email and an account without a company assignment. The user signs in with Google, and the application retains its status and data. Removing the designation restores the applicant flow while the application is pending. A reviewer cannot decide their own application.

Approval creates a standalone draft company, assigns the applicant as its **Business Owner**, grants workspace pages and records the approval in one transaction. The owner completes company setup and can create, post and send invoices. Existing TINs cannot be claimed through onboarding. The application's approval concerns workspace access. The company still completes invoice setup and any applicable BIR requirements.

### Google sign-in

Cloud deployments can enable Google sign-in and signup with `GOOGLE_OAUTH_ENABLED=true`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the backend environment. Configure the Google OAuth web client with the exact redirect URI `<FRONTEND_URL>/api/v1/auth/callback/google` and the matching frontend origin. In production, `FRONTEND_URL` must use HTTPS. The existing trusted origins and CORS lists must include that origin. The login and registration forms discover availability from `GET /api/v1/auth/providers`.

The mobile app signs in with Google's native SDK instead of the redirect (ACC-8): it posts a Google ID token to `/api/v1/auth/sign-in/social`. The backend accepts it only when `GOOGLE_MOBILE_CLIENT_IDS` lists the app's OAuth client IDs and web Google sign-in is on; the token must be signed by Google and issued to one of those clients. The same account rules, two-factor refusal and session audit as the web apply. Setup: `apps/mobile/docs/google-sign-in.md`.

New Google users start onboarding as applicants. Google sign-in uses the provider account identifier and never attaches to an existing account based on its email address. Accounts enrolled in the application's two-factor authentication continue to sign in with their password and second factor.

### Transactional email

Set both Resend keys in the backend environment to deliver password recovery and reset notifications, two-factor codes, and buyer invoices over Resend's HTTPS API. `RESEND_FROM_EMAIL` accepts a display name and an address from a verified sending domain, for example `"Accounting <noreply@example.com>"`. Keep the API key on the backend. Deployments that leave both keys unset or blank keep their existing Gmail or on-premises SMTP settings. The buyer delivery record stores the provider's acceptance identifier when available.

## Setting keys
| Key | Where | Default | Ticket |
|---|---|---|---|
| `API_BASE_URL` | mobile `--dart-define` (existing) | none; release builds require `https://` | FND-2 |
| `SENTRY_DSN`, `POSTHOG_TOKEN`, `POSTHOG_HOST` | mobile `--dart-define` (existing) | unset = off | (MOB-4) |
| `APP_LINK_HOSTS` | mobile `--dart-define` | the environment's web host from FND-1, comma list | ACC-3 |
| `PLATFORM_ADMIN_USER_IDS` | backend (existing) | unchanged; mobile never shows platform tools | FND-4 |
| `GOOGLE_OAUTH_ENABLED` | backend | unset keeps the Google signup and web buttons disabled | Applicant onboarding |
| `ONBOARDING_ADMIN_USER_IDS` | backend, comma-separated staff user IDs | unset uses existing platform reviewers | Applicant onboarding |
| `ONBOARDING_GOOGLE_REVIEWER_IDENTITY` | backend, one existing user ID and verified Google email in `user-id:email` format | unset preserves the existing applicant restrictions | Applicant onboarding |
| `APP_LINK_ANDROID_PACKAGE`, `APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS` | web server env (runtime) | unset = `/.well-known/assetlinks.json` answers 404 (today) | DLV-4 |
| `APP_LINK_IOS_APP_IDS` | web server env (runtime) | unset = `/.well-known/apple-app-site-association` answers 404 (today) | DLV-4 |
| `BUYER_SHARE_SIGNING_SECRET` | backend, same secret on all instances | unset uses a strong `BETTER_AUTH_SECRET` | Buyer QR recovery |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | backend | both unset keeps existing SMTP settings | Transactional email |
| `GOOGLE_MOBILE_CLIENT_IDS` | backend, comma-separated Android and iOS OAuth client IDs | unset or blank = Google ID-token sign-in stays off (today); used only while web Google sign-in is on (cloud, `GOOGLE_OAUTH_ENABLED=true`) | ACC-8 |
| `GOOGLE_SERVER_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID` | mobile `--dart-define` (public client IDs, not secrets) | unset = no "Continue with Google" button | ACC-8 |

The app-link association files are served by env-gated web routes (DLV-4, owner decision): `apps/web/app/.well-known/assetlinks.json/route.ts` (Android package, e.g. `com.quanby.einvoicing`, and its signing certificate SHA-256 fingerprints) and `apps/web/app/.well-known/apple-app-site-association/route.ts` (team ID + bundle ID). Both list only `/reset-password`, `/buyer-invoice/*` and `/accounting/sales-invoice/scan/*`, hold public values only, and answer 404 until their keys are set.

## Risky flows (referenced by name in ticket technical notes)
Standard list, view and form screens need no flow.

| Flow | Happy path | Key failure branch | Why it's risky | Tickets |
|---|---|---|---|---|
| **RF-1 Session** | Sign in (OTP if requested) → cookie in Keychain/Keystore → POST renewal while active → resume revalidates | Timeout → `temporarily_unavailable` with Retry, drafts kept; 401 → revoked path: purge workspace view, keep drafts per PRD D3 | A false sign-out loses work; a missed revocation keeps access | FND-3, ACC-1, ACC-2, WSP-4 |
| **RF-2 Workspace switch** | Confirm → context generation +1 → cancel in-flight → close forms → purge that context's cache → load new context | A late response with an old generation is discarded; access loss → purge and require a fresh context | Previous company's data could appear in the new one | WSP-1, WSP-2, WSP-4, INV-13 |
| **RF-3 Write safety** | Persist `operation_record` (UUID + payload) → dispatch once → confirmed | Response lost → `unknown` → refresh and reconcile → retry only the same UUID when the write register marks the write replay-safe; otherwise manual reconcile | Duplicate invoices, memos or refunds | INV-6, INV-7, INV-8, CRD-2, CRD-4, CRD-5, CRD-6, COL-1 |
| **RF-4 Document preparation** | Version `pending` → `ready` → stream bytes | `failed` → explicit retry with write authority; archive denied → denied state, never a local rebuild | A retry must not repeat the sale; a rebuild would show wrong facts | INV-2, INV-3, CRD-4 |
| **RF-5 Offline draft** | Prepare online → capture with UUID and OFF reference → reconnect as the same user → sync the exact operation → server maps record and serial → review and post online | Lost ack → `unconfirmed` → replay the same operation; other user or context → not sent; lease expired → capture disabled | Duplicates, renumbering or cross-user sync corrupt records | OFF-1, OFF-2, OFF-3, OFF-4 |
| **RF-6 Link and QR authorization** | Allowed host and route → buyer token opens the public view only; staff scan → sign in if needed → server checks company and branch → detail | Unknown host or route → ignored; foreign or expired token → expired state, no data | A link could expose another company's invoice | ACC-3, DLV-3, DLV-4 |
| **RF-7 Credit and refund caps** | Fresh source and histories → request within remaining caps → approve → post once → refund within credit and refundable tender | Histories refreshing → all writes paused; stale history or modified replay → rejected, no second request | Over-credit or double reversal of sales and VAT | CRD-2, CRD-3, CRD-4, CRD-5, CRD-6 |

## State machines
**Write operation (P08, P09)**: `draft_entered → persisted (UUID + payload) → dispatching → confirmed | rejected | unknown`; `unknown → reconciling → confirmed | rejected`. A retry reuses the same UUID and payload; a changed payload means a new UUID.

**Invoice as seen by mobile (F3)**: `editing → created(draft) → posting → posted`. If `posting` fails, the result is `saved_unposted`, and the same record ID is reopened in Save & Post. A posted invoice never goes back.

**Document preparation (P13)**: `pending → ready | failed`; `failed → pending` only through an explicit retry (`invoice.document.retry`). This is independent of the invoice's financial state.

**Credit memo (F5)**: `requested → approved → posted`, or `requested → rejected`. **Linked refund**: `requested → approved → posted`, or `requested → rejected`. It needs a posted memo.

**Offline draft (F6, M24)**: `captured → pending → syncing → synced(draft created, mapped to record or serial)`. From `syncing` it can also go to `failed` or `unconfirmed`. `unconfirmed → syncing` replays only the same operation; `failed → review` (user edits make a new operation) or `discarded` (explicit confirmation). It is never `issued` on the device.

**Session (P01, F1)**: `unknown → checking → active | signed_out | temporarily_unavailable`. `temporarily_unavailable` keeps drafts and offers retry. It is never treated as signed out.

## Cross-epic ownership risks
| Shared thing | Written by | Rule |
|---|---|---|
| `services/api/api_client.dart` and interceptors | FND-3 (owner), WSP-1, FND-4 | New behaviour goes in a new interceptor class registered in `api_client.dart`. Existing interceptors aren't edited by feature tickets. |
| Capability map `core/access/capabilities.dart` | FND-4 (owner) | Feature tickets add keys **only** as listed in this file. A new key needs this doc changed first. |
| Local database schema (drift) | WSP-2 (owner: `cache_entry`), INV-6 (`operation_record`), OFF-1 and OFF-2 (`prepared_snapshot`, `offline_draft`) | Each table is added through a numbered drift migration in its owning ticket; no ticket alters another's table. |
| Golden fixtures `packages/contracts/fixtures/calculation/*.json` and `fixtures/documents/*.pdf` | FND-5 (owner) | Feature tickets add cases (`packages/e2e-web/scripts/calculation-cases.mjs`); only backend changes alter expected values, regenerated by `pnpm --filter @repo/backend fixtures:calculation` from the real API on the harness database. A pull request that changes a value fails the `Calculation fixtures` check until a person adds the `calculation-fixtures-approved` label. Partial collections: `payments.create` is mounted (COL-1); its calculation cases are not added yet (collections reuse the existing settlement code unchanged). |
| App-link allowlist `core/navigation/app_links.dart` and the two `.well-known` files | ACC-3 (owner) | DLV-4 adds the buyer and scan routes; no other ticket edits them. |
| Write register `apps/mobile/docs/write-operations.md`, `mobile-idempotency.e2e-spec.ts`, `setup-read-only.e2e-spec.ts` | WSP-3 (owner) | Every write ticket marks its operation there before using automatic retry. |
| Backend `users` module | ACC-1, ACC-2, ACC-5, ACC-7, SET-9, SET-10 | New endpoints go in a separate controller file per concern; existing handlers keep their behaviour (SYNC-2 diff). |
| Backend `workspace-data` module | SET-6, SET-7, SET-8 | Additive DTO fields only; old field names keep working for the web. |
| Downtime read services | OFF-6 (reconciliation and notices) and OFF-7 (report), each owning its own read | The branch predicate is behind the same code path for web and mobile, and the web change needs product sign-off in the PR. |
