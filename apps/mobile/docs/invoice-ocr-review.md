# Review and apply a scan (INV-13)

After a scan (INV-12) returns, the new-invoice editor turns the OCR result
into a proposal (`proposeInvoice` in
`lib/features/invoices/data/ocr_review.dart`). A strong proposal goes
straight into an empty editor. Anything else opens the review sheet, where
the user picks what to apply. OCR only proposes draft data. It never issues
the invoice, never verifies a buyer or a TIN, and never computes money (P05).

## What the scan proposes

| Scan field | Used as |
| --- | --- |
| `invoice_number`, `document_date` | Read-only in the review. They go into the source note, because the editor has no invoice-number field. |
| `customer_name` | The typed buyer name. |
| `customer_tin`, `customer_address` | Shown as cues only. |
| `total_amount_due`, `amount_due`, `total_amount`, `total_sales_vat_inclusive` | The total, read-only, normalized as a string. |
| Table rows (Description, Quantity, Unit price, Amount) | Proposed lines. |

Amounts are normalized as strings only: `PHP`, `₱`, commas and spaces are
dropped. Nothing is added up on the phone.

## Strong result (AC1, M10)

A proposal is strong only when all of these hold:

- `overallConfidence` is at least 85 (the worker scores 0 to 100);
- the invoice number, buyer name and total are found, and each is at least
  85 or unscored;
- at least one line is usable (it has an amount, or a quantity and a unit
  price);
- `hasHandwriting` is false;
- there is no warning other than the worker's standing advisory ("Review
  recognized names, dates, TINs, quantities, and amounts against the
  original before applying the scan..."), which comes with every PaddleOCR
  result.

A strong result is applied automatically only when the editor is empty and
not locked. Auto-apply fills the typed buyer name and the source note
("Scanned source document: invoice no. X, dated Y."). Both show the helper
text "From OCR. Check it against the paper invoice." until the user edits
them. The scan summary says the scan was applied, and **Review scan**
reopens the review for the lines.

Lines are not applied automatically. An editor line is a catalog item, so a
scanned line needs the user to pick the item first.

## Review sheet (AC2, AC3)

Every other result opens the review sheet. **Review scan** reopens it later.
The sheet shows:

- the overall confidence and the missing-field cues (invoice number, buyer
  name, total, lines, line amounts);
- the handwriting warning and any other blocking warning;
- the invoice number, date and total, read-only, each with its confidence;
- a buyer checkbox, the scanned TIN, and **Find customer**;
- a checkbox for the source note;
- one card per scanned line, with **Pick item**. A line's checkbox is
  enabled only after an item is picked.

Nothing is ticked at first, and **Apply selected** stays disabled until
something is. Applying:

- replaces the buyer or notes only when that box is ticked. If the editor
  already has a different value, a **Replace current entries?** dialog lists
  each change, with **Keep current** and **Replace**;
- appends picked lines and never replaces existing ones. The unit price is
  the scanned one, or the item's saved price when none was read;
- keeps every current entry the user didn't tick or the scan didn't find.

## Customers (AC5, M08)

The scan never picks a customer record. Ticking the buyer applies the
scanned name as a typed name. **Find customer** opens the normal customer
picker. A customer chosen there is used instead, and when its saved TIN
differs from the scanned one (first 9 digits), the sheet says so.

## Late results and switches (AC4, RF-2)

- A workspace switch closes the review sheet and drops the scan.
- A review answer is applied only if the editor is still open, the scan is
  still the current one, and the workspace hasn't changed.
- INV-12 already drops a scan result that arrives after a switch or after
  the editor closed.

## Server side (AC6)

No server change. INV-12's guard already refuses `POST
/ocr/uploads/{id}/process` for an `invoices` scan without an invoice entry
page (`invoice.draft.write`) with a 403, audited once.

## Tests

- `test/ocr_review_test.dart`: the proposal (field keys, totals, lines,
  missing cues, warnings, the strong rule), the auto choice, replacements,
  the TIN cue, and `applyOcr` on the draft controller (marks, appended
  lines, kept entries, marks dropped on edit or switch, an empty choice).
- `test/invoice_ocr_review_test.dart`: the editor with a fake scan.
  Auto-apply with the From OCR marks, the review with missing cues and a
  disabled Apply, the replace dialog, the customer picker and TIN cue,
  picking an item for a line, the workspace switch, and **Review scan**.
