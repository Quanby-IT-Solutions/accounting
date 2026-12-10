# Company Profile: identity and registration (SET-1)

More › Company Profile (`/more/company-profile`) edits the company's identity
and registration, the facts invoices carry (M16 part 1). Permits, tax relief,
registered taxes and the logo are SET-2; this screen keeps them exactly as
saved.

## Fields

| Section                      | Fields (server key)                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                     | Name of taxpayer `legalName`, Trade name `tradeName`, TIN `tin` (000-000-000-00000, with the five-digit suffix), Branch code `branchCode` (five digits)                                                                                                                                                                                                                                                           |
| Registration                 | TIN issuance date `tinIssuanceDate`, Registering office `registeringOffice` (Head office / Branch), RDO code `rdoCode`, COR number `birCertificateOfRegistrationNo`, Taxpayer type `taxpayerType`, Taxpayer size `vatTaxpayerClassification`, Business registration date `businessRegistrationDate`, PSIC code `psicCode`, Business category `businessRegistrationCategory`, Line of business `dtiPsicDescriptor` |
| Address and contact          | `businessAddress`, `zipCode`, `registeredEmail`, `registeredPhone`                                                                                                                                                                                                                                                                                                                                                |
| Tax status and issuing scope | VAT status `businessTaxRegime` (VAT registered / Non-VAT), Issuing scope `issuingScope` (Goods / Service / Goods and Services)                                                                                                                                                                                                                                                                                    |
| Software and provider        | Software name, software version, supplier accreditation number: managed by the platform, read-only                                                                                                                                                                                                                                                                                                                |

## Load and save

- **Load:** `GET /setup/module-records?module=company-profile`. It reads the
  saved company and never creates one or resets a draft. Fields appear, and
  can be edited, only after the load completes. A workspace switch starts a
  new load and a new form (P03, RF-2).
- **Save:** `POST /setup/save-step` `{step: "company", draft}`.
  - The draft is the whole loaded record with the edits on top
    (`CompanyProfile.draft`). The server saves a key left out as blank, so
    sending only the edited fields would wipe SET-2's facts.
  - The write is registered and replay-safe (`setup.saveCompany`, see
    [`write-operations.md`](write-operations.md)). One key per edit is kept
    until the server answers.
- **Indicator:** "Unsaved changes", "Saved" (after a save on this screen) or
  "All changes saved".

## Errors

| Answer                                                      | Shown                                                                                                      | Entries    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------- |
| 400 with `error.details.field` (SET-1)                      | The server's message on that field; the banner says "Not saved. Check the highlighted field."              | Kept       |
| 400 for a field this screen does not edit (a SET-2 fact)    | "Not saved: <server message>"                                                                              | Kept       |
| 403                                                         | "Not saved. The server did not accept this change for your account in this workspace."                     | Kept       |
| Lost answer                                                 | Resent once with the same key; if still lost, "The answer was lost…" (the next save sends the same change) | Kept       |
| An answer for an earlier workspace (`StaleContextResponse`) | Discarded; that form is gone after the switch (RF-2)                                                       | (new form) |
| Any other failure                                           | "Not saved. Your entries are kept. Try again."                                                             | Kept       |

A failed save never says "Saved" and never refreshes setup readiness. A
successful save refreshes readiness (WSP-3).

The server checks the profile (`company-profile-validation.ts`), including
these SET-1 rules:

- TIN as 000-000-000-00000 and Branch Code as five digits;
- TIN Issuance Date and Business Registration Date not after today's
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

- `test/company_profile_test.dart`: parsing, the full-record draft, field
  refusals, each criterion, re-enabling Save after a refusal, and
  accessibility.
- `integration_test/company_profile_test.dart`: device proof in a fresh
  sandbox (North's administrator and branch staff).
- Backend: `company-profile-save.e2e-spec.ts`, `company-profile-field-errors.spec.ts`,
  `setup-read-only.e2e-spec.ts` (save-step), `mobile-idempotency.e2e-spec.ts`
  (setup.saveCompany).
