# Tax Settings (SET-4)

`/more/tax-settings` lists the company's tax configurations (M18) and lets a
user with `setup.tax.manage` add, edit, archive and restore them. Arbitrary
tax formulas are not editable (guide M18).

## Reads and writes

| Action | Request | Write register |
| --- | --- | --- |
| List | `GET /setup/module-records?module=tax-configuration` (no-store) | none |
| Add | `POST /setup/save-step` `{step: "tax", draft}` | `tax.create` |
| Edit | `PATCH /setup/records/tax/{id}` with the saved record and the edits | `tax.update` |
| Archive / Restore | `PATCH /setup/records/tax/{id}/status` `{status}` | `tax.status` |

- An edit sends the saved record back with the edits on top, so the Output
  VAT account and BIR payment mappings (not shown on the phone) and the saved
  status stay as they are.
- None of the three is resent automatically (`replaySafe: false`); a lost
  answer is shown, and the next Save tap sends the same key.
- A save refreshes setup readiness (WSP-3).

## Preset (SET-14)

The web's optional preset, above the codes for a user who may change them.
The Company Profile's Business Tax Registration (`GET /setup/module-records?
module=company-profile`, `businessTaxRegime`, read as the web reads it) picks
it:

| Registration | Codes |
| --- | --- |
| VAT | VAT12, VATEX, ZERO, NONVAT, OOS |
| Non-VAT | NONVAT, VATEX (exempt sales), OOS, all 0% |
| none | no preset; "Choose Business Tax Registration in Company Profile…" |

- A Non-VAT seller with active or default VAT codes sees the web's warning
  listing them; applying never changes them.
- The card has a "Preview preset" button, and what applying did stays in the
  card until the screen is left or the workspace changes (RON-400).
- The preview is the web's table (RON-401): code, name with its details, and
  "Will add" or "Already saved · <status>", one row per code. With large text
  each row stacks. A screen reader reads a row as one item.
- Apply sends `POST /setup/initialize-records` `{module: "tax"}`
  (`tax.preset`). The server adds only the missing codes (existing names,
  statuses and mappings stay) and refuses an unconfigured registration (400).
- After the answer the codes are re-read and every preset code must be there;
  the preview then closes with the web's message. A failed re-read or a
  missing code offers "Retry saved records", which only re-reads.

## In workspace setup (RON-400)

As step 2 of the wizard the screen is laid out as the web's: title, preset
card, "Current Tax Code Records" with a small "Add Tax Code" beside it (below
it without room), then every saved code with its status. There is no filter
line and no bar of its own. The wizard's bar is the only one: Previous, Skip
and the one filled save button, in one row where the labels fit. Outside setup
the page keeps its filters and its pinned "Add tax code".

## Delete during onboarding (SET-16)

While onboarding is not finished (`GET /setup/state`), a company
administrator with `setup.tax.manage` can delete a tax code from its form,
after a confirmation: `DELETE /setup/records/tax/{id}` (`tax.delete`). A code
used by a product, an invoice or another setup record is refused (409, the
server's words). After onboarding there is no delete, only archive (the web's
rule).

## The form (RON-409)

The web's order, labels and help. The treatment comes first and decides the
rest:

- **Rate:** VATable starts at 12. Every other treatment is 0 and locked
  ("Always 0 for this treatment."). An old saved rate that does not fit its
  treatment is set to 0 when the form opens, and counts as a change to save.
- **Name:** filled in (`standardTaxName`: "VAT 12%", or the treatment). It
  follows the treatment and the rate. Tax Name shows only for a saved code
  with its own name, which never changes by itself; left blank, the standard
  name is sent.
- **Discount VAT Rule:** shows only where one is saved (never for a Non-VAT
  company); a saved one is always sent back.
- A Non-VAT company chooses Non-VAT, "Exempt sales (no VAT / percentage tax)"
  (sent as `VAT Exempt`) or Out of Scope.

## Who decides

The phone checks only required fields, the rate's format, that the rate fits
the treatment ("Enter the VAT rate. A VATable sale cannot use 0%."), and real
dates. The
server decides everything else and names the refused field in
`error.details.field` (`invalidTaxField`, message unchanged):

| Refusal | Field |
| --- | --- |
| A Non-VAT seller choosing VATable or Zero Rated, or a non-zero rate | `taxType` / `rate` |
| An invalid date, or effective-to not after effective-from | `effectiveFrom` / `effectiveTo` |
| A code that already exists in the company (409) | `code` |
| A second active default tax code (409) | `isDefault` |

Changing a code never reprices an issued invoice: the routes write only
`tax_configurations` (`setup-tax-settings.spec.ts`, and
`setup-tax-settings.e2e-spec.ts` on a fixture invoice).

## Access (G08)

- The screen needs the Tax Configuration page grant; without it, it is denied.
- A read-only workspace sees the codes with no actions.
- The record routes are marked `@AuditPageDenial({ module: "setup",
  entityName: "Tax configuration" })`: a forced write from staff without the
  grant or from a user without write authority answers 403 and is audited.
  Creates use `save-step`, already marked (SET-1).
