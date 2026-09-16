# Setup records and invoice template verification

- Added Actions / Delete to the onboarding account and tax-code tables, backed by company-scoped DELETE endpoints.
- Setup tables now load persisted records rather than displaying fictional starter rows. Defaults initialize once; later saves do not recreate deleted defaults or overwrite existing defaults.
- Invoice template displays Company Name from Company Profile, keeping its database ID internal.
- Live preview uses the seller fields from the editor instead of hard-coded Quanby sample identity. Neutral shared defaults and legacy-value replacement prevent unintended demo branding.

## Verification

Used isolated local QA database on ports 3100/3101; no business data in the configured application database was deleted.

- Browser: delete account and tax-code rows; reload; verify deletion persists.
- Browser/API: account remains deleted after Save and Continue; tax code remains deleted after saving tax setup.
- API: referenced records reject deletion with 409; another company's record rejects deletion with 404.
- Browser: Company Name shown instead of Company ID; company seller name/TIN/address rendered; editing, saving, and reloading retains the new seller name with no Quanby Solutions identity in the invoice preview.
- 87 backend tests passed, including deletion validation, missing records, foreign-key conflicts, no default recreation, and template identity regressions.
- Web/backend typechecks, targeted frontend lint, contracts build, and whitespace checks passed.

Required posting accounts still need to be configured before completing setup; records already referenced by transactions or setup mappings cannot be deleted until those references are resolved.

## Delete → Save → Previous regression

Reproduced a deleted row being recreated because its code remained in the unsaved form. Successful deletion now clears a matching form draft as well as an explicitly selected edit record. Added `setup-delete-navigation.spec.ts`; both account and tax-code tests passed through delete, save, Previous, database read, and reload. Web typecheck and component lint passed.

## Permanent company initialization markers

Added nullable timestamp markers to `companies` and updated the demo seed. Initialization atomically claims the company marker and inserts defaults in one transaction. The migration preserves existing companies, including empty setups, and was applied to the configured database without reseeding. Checklist edits no longer reset initialization. Tax saves and completion do not generate dependent starter data when account/tax prerequisites are missing.

Integration test `packages/db/test/company-setup.integration.ts` verified concurrent initialization, delete-all for both tables, checklist reset, repeated initialization, saves of both empty steps, and two-company isolation. The emptied company retained zero rows; the other retained 12 accounts and 4 tax codes. Run only with the isolated QA database and API on port 3100. Backend: 92 tests passed; web/backend typechecks and database build passed.

## Table-first setup and modal editing

Removed Company Profile Status selector and badge. Account/tax onboarding shows tables first, with Add/Edit dialogs and Save Changes. Cancel resets drafts and successful saves reload persisted company records. Derived account mapping descriptions are read-only.

Fixed nested API error handling. VAT12 deletion was blocked by a product reference; the UI now explains that the assignment must be changed in Products and Services. Transaction references remain protected; unused records delete normally. No business data was removed to bypass constraints.

New saves retain notes, active state, system-required account setting, tax expiry and discount rules. Tax creation respects the company-owned output account. No additional migration or seed reset was needed.

Validation: two browser tests passed for modal creation, saved notes, editing, reload, cancellation, deletion, Save and Continue, Previous, and reload. Visually inspected table/modal; verified Company Profile has no status selector and referenced VAT12 displays the dependency explanation. Web/backend typechecks, targeted web lint, and all 92 backend tests passed.

## Simplified invoice template and issuing scope

Removed Logo URL, Logo Alt Text, Footer Note, and Display Options controls; logo upload remains. Hidden settings retain valid saved/default values and do not require user input. Company Profile derives Sales Invoice for its goods title and Service Invoice for its services title. The template uses the saved issuing scope: fixed Sales Invoice for goods, fixed Service Invoice for services, or a two-option document-title selector for both. Payment Receipt retains its own label. Changing document title no longer reloads the form and loses unsaved edits; Reset also restores the document title.

Added template-scope.spec.ts: against the isolated QA database, saved each of the three company scopes, checked title controls, saved the simplified template, and reloaded to verify the selected title and edited brand persisted. Passed. All 92 backend tests and targeted frontend lint passed.

## Company template loading

Template form and preview now wait for authenticated company lookup and matching company/template data to populate the editor. Switching template types clears the loaded marker. Failed company lookups return HTTP 500 instead of empty successful defaults; the page offers Retry and hides the preview on load errors. Background refetches do not reset an already loaded editing draft.

Browser regression simulated delayed and failed company requests: no editor/default preview appeared while loading or after failure; Retry loaded the company template. Both template-scope browser tests passed, including save/reload across all scopes. Web typecheck passed.

## Opening balances table and completion

Replaced hard-coded opening balances with a company-scoped GET endpoint and persisted journal rows. Add opens a modal selecting the company's active posting accounts; Edit/Remove manage the table draft, with totals and Save Opening Balances. Saving validates company account ownership, duplicate accounts, non-negative amounts, one-sided entries, and balanced totals. GL mappings are created for the selected company account codes without overwriting global account names.

Finish Setup now reads nested backend errors and missing requirements, with links to review profile/accounts/tax. An incomplete QA profile correctly rejected completion. A separate fully configured QA company passed the browser flow: empty table, add 1010 debit and 3100 credit, save, reload persisted balances, Finish Setup, dashboard, and isComplete=true. Backend suite: 92 passed. The local-only fixture generator is packages/db/test/opening-setup.fixture.ts; its DATABASE_URL guard prevents use outside accounting_astra_qa_20260916. The UI test uses OPENING_TEST_EMAIL for a new fixture.

## Opening balance autosave and sample cleanup

Removed Save Opening Balances. Add/Edit/Remove await database persistence before updating the table. Partial or empty sets save as Draft journal entries with no posting metadata; Finish Setup validates balance and posts the complete entry. Browser checks passed for add/reload/finish, edit/reload, remove/reload, and removing the final row. Web/backend typechecks, web lint, and 92 backend tests passed.

At the user's request, cleared only the three confirmed original sample lines (50,000 debit cash; 25,000 debit receivables; 75,000 credit equity) from Edwards Kline Plc's incomplete setup. The transaction verified company ID, journal reference, exact amounts, and sample notes before removing lines and marking the empty entry Draft. A follow-up database read confirmed no remaining opening lines for that setup.

## Custom account completion and setup skeletons

Removed the hard-coded requirement for all twelve starter account numbers from company setup completion. A company's active posting accounts now satisfy the Chart of Accounts step, including custom codes. Updated the chart page requirements/metrics to match. Existing tax and balanced-opening validations remain.

Added shared profile, table, and template skeleton variants and route loading boundaries for Company Profile, Chart of Accounts, Tax Configuration, Invoice Template, and Opening Trial Balance. Record-loading state now gates the shared setup form/table, preventing empty initial forms while requests run.

Verified with isolated browser fixture: renamed payable account 2000 to 20011, added/saved opening balances, reloaded, and finished setup to dashboard; isComplete=true. Backend suite: 92 passed. Web/backend typechecks and targeted web lint passed.

Template scope/save/reload and delayed loading/error/retry browser tests also passed with the new skeleton. The repeated-save test now uses a unique brand value so it actually changes the form on every run.

## Sales invoice scope and PDF preview

- Company issuing scope now restricts invoice creation: goods = Sales Invoice, services = Service Invoice, both = either. Backend create, update, and posting enforce the same rule.
- Create/edit and saved-invoice dialogs embed generated PDF bytes with a Download / Export PDF button. Unsaved previews are marked DRAFT and do not write invoices or allocate document numbers.
- Saved PDF requests use stored invoice/preview values and company templates, and verify company ownership. Draft seller branding comes from the authenticated company's template. Rendering reuses the existing script-disabled Chromium renderer with embedded fonts and trusted image origins; the configured S3 bucket is allowed for uploaded logos.
- Removed hard-coded demo company/customer/item defaults and shared cross-session setup-option caching from the sales invoice form. Fixed a conditional hook in its invoice-number preview.
- Verified 98 backend tests, backend/frontend TypeScript, and focused frontend ESLint. Browser test exercised all three scopes, rejected invalid API invoice types, and downloaded actual `%PDF-` files. Separate API test exported seeded saved Sales and Service Invoices and rejected cross-company access. All writes used the isolated local QA database.
- Rendered and inspected the generated one-page A4 PDF and the embedded browser PDF viewer.

## Company dashboard and inline catalog creation

- Replaced the administrator dashboard's sample metrics, chart, clients, and recent/outstanding invoice lists with authenticated company queries. Totals use posted, paid, and partially paid invoices; collections use posted payments. The chart covers the last six months. Empty companies display zero totals and empty states; query failures display a retry state.
- Setup coverage is calculated against the five required steps. Available modules are labeled as availability rather than transaction activity.
- Extracted the existing Products & Services manager into a shared component. Invoice product/service selectors now open its existing Add Item modal, persist the record, refresh the catalog, and select the new item while retaining the invoice draft, including its unit and price.
- Service/fee records without a SKU receive a unique server-generated code, avoiding duplicate blank SKU failures. Database failures no longer expose SQL in the response.
- Validation on the isolated local QA database: three Playwright tests passed (empty dashboard, catalog creation from invoices, stored invoice totals and company isolation), TypeScript passed, and focused application ESLint passed. Visually reviewed the dashboard at desktop size.
- Test-created catalog items were archived in the isolated QA database. No production financial records were changed.

## Invoice numbering and save correction

- Removed the draft watermark and draft PDF header from the invoice form's PDF export. Preview uses the company series number displayed in the form; the definitive number is allocated under the existing transaction lock on save. Removed the fabricated serial fallback and refreshed series on reopening the form.
- Root cause of the user's save failure: the company had no branches or POS terminals, but the accounting invoice form required their hidden IDs. Accounting invoices now allow absent POS references. Supplied references still undergo company/branch validation; customer ownership checks remain in place.
- Added and applied the additive migration `20260916123000_accounting_invoice_optional_pos.sql` on QA and the application's database. Existing records and foreign keys are retained. Related payment, discount, adjustment, void, return, refund and analytics types support invoices without POS hardware.
- A cash invoice that has already saved but cannot finish posting now returns its saved ID/number and a posting error, instead of reporting the whole create operation as failed. Validation errors are displayed above the modal footer and remain visible.
- The user's company currently has no active Accounts Receivable or Cash account. Saving now succeeds, but posting/settlement requires the missing control accounts. No deleted accounts were silently recreated.
- Validation: 100 backend tests passed; four Playwright checks passed covering create/edit/reload without POS, successful paid cash invoices without POS, issuing-scope PDF previews/downloads, and saved PDF company isolation. Backend build and TypeScript passed; web TypeScript and focused ESLint passed. Extracted PDF text confirms the series invoice number and no DRAFT / NOT ISSUED watermark.
- Financial test records were created only in the isolated QA database.

## Simplified invoice item creation

- Invoice-side Add Item now contains only product/service name, optional description, optional unit/billing unit, and selling price/service fee. Type is inferred from the invoice; SKU/barcode are generated, status defaults to Active, and blank descriptions use the item name.
- The full catalog manager retains cost and ledger settings. Quick creation uses the company's active posting income account 4000/4010 when available, or its sole income account; ambiguous/missing mappings can be configured in the catalog without blocking item/draft capture.
- Account mappings are checked at invoice posting. Product inventory/COGS mappings are required when a nonzero cost will be posted; no inventory cost is invented during quick creation. Mapped invoice lines no longer depend on the unrelated manual-service default revenue account.
- Verified both simplified modals visually and with browser tests: product/service creation, multiple services, generated codes, automatic existing-company revenue mappings, and preserving the invoice draft. A basic product created without cost/inventory inputs successfully posted and recorded payment in QA. Four browser tests, 100 backend tests, backend build, web TypeScript, and focused web ESLint passed. No application financial records were changed for testing.
