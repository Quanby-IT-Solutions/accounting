# Company Profile (SET-1, SET-2)

Setup › Company Profile (`/more/company-profile`) edits the company's identity
and registration (M16 part 1, SET-1), and permits, registered taxes
and the logo (M16 part 2, SET-2).

## Fields

| Section                      | Fields (server key)                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                     | Name of taxpayer `legalName`, Trade name `tradeName`, TIN `tin` (000-000-000-00000, with the five-digit suffix), Branch code `branchCode` (five digits)                                                                                                                                                                                                                                                                     |
| Registration                 | Registering office `registeringOffice` (Head office / Branch), RDO code `rdoCode` (dropdown with code and office name), Legacy COR reference `birCertificateOfRegistrationNo`, Taxpayer type `taxpayerType`, Taxpayer size `vatTaxpayerClassification`, Business registration date `businessRegistrationDate`, PSIC code `psicCode`, Business category `businessRegistrationCategory`, Line of business `dtiPsicDescriptor` |
| Address and contact          | `businessAddress`, `zipCode`, `registeredEmail`, `registeredPhone`                                                                                                                                                                                                                                                                                                                                                          |
| Tax status and issuing scope | VAT status `businessTaxRegime` (VAT registered / Non-VAT), Issuing scope `issuingScope` (Goods / Service / Goods and Services)                                                                                                                                                                                                                                                                                              |
| Software and provider        | Software name and version, managed by the platform                                                                                                                                                                                                                                                                                                                                                                          |

**Legacy COR reference (RON-371).** As on the web, the field is optional and
shows only while a reference is saved. It stays on screen while it is being
cleared and goes once the cleared profile is saved. A company without one
never sees it, and the save still sends the key (blank).

Field labels, help and placeholders are the web's (RON-399; the full list is
`companySections` in `company_profile_screen.dart`). A required field has `*`
after its label, read out as "required".

A previously saved RDO code remains selectable. Company Profile does not ask
for TIN Issuance Date or whether the company avails of tax relief. A save keeps
historical values already on file.

## In workspace setup (RON-399)

As step 1 of the wizard the same form has the web's four sections
(`COMPANY_ONBOARDING_LAYOUT`) under a "Required fields" progress card:

| Section                        | Holds                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| Details we still need          | What is missing or wrong, then Business Tax Registration and Issuing Scope          |
| Details already on file        | A summary of what is saved and complete; "Change these details" opens the fields    |
| BIR permit to issue e-invoices | PTI No., date issued and valid until                                                |
| Optional details               | Logo, other certificate references and system facts, behind "Show optional details" |

- Fields are sorted into the first two sections by the _saved_ profile, so a
  field never moves while it is typed in.
- A problem is shown on its field, and opens the section that holds it.
  Registered taxes show here only when they have a problem.
- "Save and Continue" names every missing required field before anything is
  sent. Outside setup the server still decides.
- The save sends the whole profile, the hidden fields too.

Setup › Company Profile keeps its own sections.

## Permits, registered taxes and logo (SET-2)

| Section          | Fields (server key)                                                                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permits          | PTI No. `eInvoicePermitNo`, date issued `eInvoicePermitIssuedAt`, valid until `eInvoicePermitValidUntil`. All optional                                              |
| Registered taxes | `registeredTaxTypes`: up to 50 rows of tax type, form type, filing start date, filing frequency, filing due date. A row with nothing typed is dropped by the server |
| Company logo     | `logoUrl`: PNG, JPG or WebP up to 5 MB                                                                                                                              |

- The company PTU is part of the PTI certificate. A POS terminal’s own PTU
  can be recorded under **POS Terminals**.
- A permit date needs the permit number, Valid Until needs the date issued,
  and Valid Until cannot be earlier than the date issued.
- Nothing is inferred from a logo or a company name.
- While the server database lacks the permit columns (`databaseUpdateNotice`),
  the three e-invoice permit fields are read-only and the notice is shown.

### Logo upload

1. The picked file is checked on the phone by its content and size; a refused
   file sends nothing.
2. `POST /setup/prepare-company-logo-upload`, then multipart
   `POST /upload/single?folder=profile` (field `file`), as on the web.
3. The returned URL is an unsaved change; **Save company profile** stores it.

Neither request is a registered write: no `Idempotency-Key`, never resent. The
saved logo is previewed with `GET /upload/content?key=…`.

## Load and save

- **Load:** `GET /setup/module-records?module=company-profile`. It reads the
  saved company and never creates one or resets a draft. Fields appear, and
  can be edited, only after the load completes. A workspace switch starts a
  new load and a new form (P03, RF-2).
- **Save:** `POST /setup/save-step` `{step: "company", draft}`.
  - The draft is the whole loaded record with the edits on top
    (`CompanyProfile.draft`). The server saves a key left out as blank, so
    sending only the edited fields would wipe the rest of the profile.
  - The write is registered and replay-safe (`setup.saveCompany`, see
    [`write-operations.md`](write-operations.md)). One key per edit is kept
    until the server answers.
- **Indicator:** "Unsaved changes", "Saved" (after a save on this screen) or
  "All changes saved".

## Errors

| Answer                                                      | Shown                                                                                                      | Entries    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------- |
| 400 with `error.details.field` (SET-1)                      | The server's message on that field; the banner says "Not saved. Check the highlighted field."              | Kept       |
| 400 for a field this screen does not edit                   | "Not saved: <server message>"                                                                              | Kept       |
| 403                                                         | "Not saved. The server did not accept this change for your account in this workspace."                     | Kept       |
| Lost answer                                                 | Resent once with the same key; if still lost, "The answer was lost…" (the next save sends the same change) | Kept       |
| An answer for an earlier workspace (`StaleContextResponse`) | Discarded; that form is gone after the switch (RF-2)                                                       | (new form) |
| Any other failure                                           | "Not saved. Your entries are kept. Try again."                                                             | Kept       |

A failed save never says "Saved" and never refreshes setup readiness. A
successful save refreshes readiness (WSP-3).

The server checks the profile (`company-profile-validation.ts`), including
these SET-1 rules:

- TIN as 000-000-000-00000 and Branch Code as five digits;
- Business Registration Date not after today's
  Asia/Manila date ("… cannot be in the future.").

Every refused field carries `field`, and the message text is unchanged.

## Access (AC5)

- **Who sees it:** the screen needs the `/accounting/company-profile` grant;
  without it, it shows "You don't have access" and sends nothing.
- **Who can edit:** editing needs `setup.company.manage`, which a read-only
  workspace (G08) never has. Otherwise the fields are read-only with the
  reason, and there is no Save.
- **Server:** the save also needs administrator authority. A forced save
  without the grant, without write authority, or from a read-only workspace
  is refused with 403 and audited (`module setup`, "Company profile"; proof
  in `apps/backend/test/setup-read-only.e2e-spec.ts`).

## Tests

- `test/ron_399_company_setup_test.dart`: the setup sections, progress,
  required marks and checks (RON-399).
- `test/company_permits_logo_test.dart`: permits, registered taxes, logo
  checks and upload, read-only (SET-2).
- Backend (SET-2): `setup-permits-logo.spec.ts`,
  `setup-permits-logo.e2e-spec.ts`.
- `test/company_profile_test.dart`: parsing, the full-record draft, field
  refusals, each criterion, re-enabling Save after a refusal, and
  accessibility.
- `integration_test/company_profile_test.dart`: device proof in a fresh
  sandbox (North's administrator and branch staff).
- Backend: `company-profile-save.e2e-spec.ts`, `company-profile-field-errors.spec.ts`,
  `setup-read-only.e2e-spec.ts` (save-step), `mobile-idempotency.e2e-spec.ts`
  (setup.saveCompany).

## Attention list and BIR forms (RON-318)

"N details need attention" opens the web's readiness messages
(`data/company_readiness.dart`), computed from the values on screen; a tap
brings the field into view. It blocks nothing. Each registered tax has "Choose
BIR form" (`data/bir_forms.dart`), which fills the form type, filing frequency
and due date as the web's dropdown does. A form type can still be typed.

The e-invoice permit is kept on file and is not printed on invoices. The invoice
footer prints the loose-leaf permit number, its date issued and the approved
series only (owner, 2026-12-17).
