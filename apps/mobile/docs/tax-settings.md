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

## Who decides

The phone checks only required fields, the rate's format and real dates. The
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
