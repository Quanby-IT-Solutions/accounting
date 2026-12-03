# Saved invoice and payment documents

Every new invoice create, edit, posting, payment and payment reversal captures an
immutable document snapshot in the same database transaction as its accounting
record. Approved discount changes and posted void/refund/sales-return adjustments
also capture the resulting invoice version. Operational locks such as daily
Z-reading closure do not create another invoice PDF.

An invoice describes the sale and amount owed. A payment receipt describes one
actual collection against that invoice. Paying an invoice does not replace its
invoice file with a receipt. Every partial collection has its own receipt with
its own `PAY-<year>-<payment-id>` reference, applied amount, amount tendered,
change, invoice reference and balance before/after that collection. These are
application payment references, not a newly allocated statutory receipt series.
A reversed collection creates a separate refund receipt; the original remains.

## Mixed VAT sales invoices

For a VAT-registered seller, select **Mixed / per-line tax treatments** when an
invoice contains different tax treatments. Set each line to its configured
VATable, VAT-exempt or zero-rated treatment. VAT-inclusive and VAT-exclusive
prices are supported per line; VATable sales are reported net of VAT.

The invoice summary, preview and newly generated invoice documents show these
four amounts together: **VATable Sales**, **VAT Amount**, **VAT Exempt Sales**
and **Zero-Rated Sales**. Mixed VAT totals cannot be hidden by a template's VAT
breakdown setting. Unused categories remain visible as `0.00`. Saved invoices
use their recorded tax buckets rather than today's tax configuration.

For example, a VAT-inclusive VATable line of `1,120.00` at 12%, an exempt line
of `500.00`, and a zero-rated line of `200.00` give VATable sales of `1,000.00`,
VAT of `120.00`, exempt sales of `500.00`, and zero-rated sales of `200.00`.
Their invoice total is `1,820.00` before withholding or other adjustments.

NON-VAT sellers retain their separate classifications and cannot use mixed
treatment to charge VAT. Existing immutable archived PDFs retain their original
bytes; this display change does not rewrite an already issued document.

## NON-VAT Percentage Tax and exempt sales

For a NON-VAT seller with both Percentage Tax sales and exempt sales, select the
appropriate treatment on each invoice line. The editor, saved invoice summary,
preview and newly generated invoice PDFs display **Sales Subject to Percentage
Tax (SSPT)** followed by **Exempt Sales**. An unused category remains `0.00`.
For example, `1,000.00` of SSPT and `120.00` of exempt sales produce a `1,120.00`
invoice with no VAT added. SSPT is a sales base; displaying it does not add a
Percentage Tax charge to the buyer's invoice.

Saved invoices use their recorded seller registration, line classifications and
line net amounts after discounts. Withholding and collections do not reduce
these sales categories. The two categories must reconcile to the recorded net
invoice total in exact cents, with known zero VAT facts. Current tax-directory
settings cannot change that saved split. Missing or conflicting historical
classifications remain unconfirmed instead of assigning all sales to a category
or inventing two zero amounts. An incomplete editor calculation shows Pending.

The configured line classifications determine the split; the system does not
infer statutory eligibility from an item description or from zero VAT alone.
Mixed SSPT/exempt sales do not receive the whole-document **EXEMPT** legend.
Previously issued immutable PDFs retain their original bytes.

## Creditable Withholding Tax

The invoice editor, saved invoice summary, preview and newly generated invoice
PDFs show **Less: Creditable Withholding Tax (CWT)** as a separate item. Enter
the applicable amount in the invoice's CWT field; it is saved in the existing
`withholdingTax` field. It remains separate from discounts, VAT and the sales
categories, and reduces the net invoice amount once to obtain total amount due.
For example, a `1,120.00` net invoice with `20.00` CWT shows `1,100.00` due;
the VAT and sales bases are unchanged.

Saved previews and newly captured archives use the recorded amount without
applying current tax rates. Line discounts and VAT already reflected in the net
invoice amount are not deducted or added again. A payment/refund receipt still
reports that collection/refund's amount; it does not deduct the invoice's CWT a
second time. Previously issued immutable PDF bytes remain unchanged.

## Separate exempt and zero-rated VAT invoices

A VAT-registered seller can select one tax treatment for the entire invoice
when issuing the VATable, exempt and zero-rated components separately. An exempt
invoice prints **VAT Exempt Sales**; a zero-rated invoice prints **Zero-Rated
Sale**. These labels appear in the invoice header in the browser preview and
newly rendered print/PDF documents. The seller remains identified as VAT
registered; an exempt or zero-rated sale does not make the seller NON-VAT.

Saved transaction classifications and recorded tax buckets take precedence over
the chosen layout. For example, an exempt invoice still prints **VAT Exempt
Sales** when viewed with an older zero-rated template. Mixed invoices retain
their mixed-treatment header and all four tax-breakdown rows. NON-VAT sellers
retain their separate NON-VAT/exempt presentation.

## Prominent EXEMPT label

Confirmed transactions exempt from both VAT and Percentage Tax display a large,
bold, bordered **EXEMPT** label on the face of the sales/service invoice and
its payment or refund receipt. This is separate from a VAT taxpayer's
**VAT Exempt Sales** or **Zero-Rated Sale** legend.

Qualification requires an explicit NON-VAT seller registration and a nonempty
set of confirmed exempt/out-of-scope source lines, with known zero VAT on every
line and zero recorded VATable, zero-rated and output-VAT amounts. Ordinary
Percentage Tax sales, mixed Percentage Tax/exempt invoices, unknown historical
classifications and incomplete calculations do not receive the whole-document
label. Zero VAT alone does not establish exemption from Percentage Tax.

Saved previews and new archived documents use the recorded seller registration
and source line classifications. Receipts retain that source exemption status
after their displayed amounts change to the individual collection/refund.
Previously issued immutable PDFs are not rewritten.

## Beneficiary identification on invoices

An invoice can record a beneficiary identification type and number separately
from any discount. The saved view, preview and new invoice PDFs use these labels:

| Recorded beneficiary      | Printed identification label                                    |
| ------------------------- | --------------------------------------------------------------- |
| Senior Citizen            | OSCA or SC ID No.                                               |
| Person with Disability    | PWD ID No.                                                      |
| National Athlete or Coach | Philippine National Sports Team (PNSTM) Identification Card No. |
| Solo Parent               | Solo Parent Identification Card No.                             |
| Medal of Valor Awardee    | MOV ID No.                                                      |
| Medal of Valor Dependent  | MOV Dependent ID No.                                            |

The ID appears on the face of the primary invoice, with the buyer details. Its
leading zeroes and full text are retained. Existing saved discount evidence also
prints the appropriate ID label for its recorded category. Untyped historical
OSCA/SC/PWD numbers retain a combined label; the system never guesses the
category from the number or its prefix.

Capturing this identification alone does not apply a discount, remove VAT or
establish eligibility for a benefit. The existing verified PWD discount workflow
remains a separate choice. IDs from other benefit categories are not used to
activate that workflow. The new nullable invoice metadata requires the additive
[`20261128120000_invoice_beneficiary_identity.sql`](../packages/db/src/migrations/20261128120000_invoice_beneficiary_identity.sql)
migration before the updated application is deployed. It adds only the nullable
`beneficiary_id_type` and `beneficiary_id_no` columns and a valid-pair constraint
on `sales_invoice`; it does not backfill or reclassify historical invoices or
rewrite issued PDFs. The explicit custom-migration runner includes it for fresh
setups; application startup does not apply it. Apply this reviewed SQL through
the deployment's normal schema rollout before starting the new backend.

## Discount and VAT exemption amounts

The invoice shows the discount rate and amount separately from VAT exemption.
For the verified automatic statutory workflow, each eligible line records its
discount base, the applied `20%` discount and the actual VAT exemption rate and
amount. For example, `1,120.00` including `12%` VAT has a `1,000.00` base, a
`200.00` discount and a `120.00` VAT exemption, leaving `800.00` before CWT.
These detail rows describe the existing calculation; they do not deduct the
discount or exemption again.

Separately approved discounts print their saved rate, including `5%`, `10%`
and `20%`, alongside the recorded amount and beneficiary evidence. Their saved
VAT adjustment remains labeled as an adjustment: a capped reversal is not
presented as the full original VAT exemption. Discount reversals retain their
recorded signs.

New automatic statutory calculations retain their breakdown as server-generated
invoice metadata. Saved views and PDFs use those facts, not the current tax
directory. Zero exemption is marked not applicable; a missing historical rate
is marked not recorded instead of assuming `12%`. The eligibility rules and
financial amounts remain unchanged. The additional nullable breakdown column
requires
[`20261128123000_invoice_statutory_discount_breakdown.sql`](../packages/db/src/migrations/20261128123000_invoice_statutory_discount_breakdown.sql)
before deployment, after the beneficiary-ID migration. The column is populated
only by the server's verified calculation on create/edit, and is preserved when
posting. Client-supplied breakdowns do not change the invoice. Existing rows stay
unset; already-issued immutable PDF files retain their original bytes.

## Supplementary document notice

Every generated payment/collection receipt, refund receipt, and sales adjustment
document prints **THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX** prominently
on its face. The adjustment output covers cancelled sales, voids, sales
returns/credit memos, refunds and corrections. Both Print and Export PDF use the
same mandatory notice.

The notice is fixed document content, not a configurable footer. It appears for
VAT, NON-VAT and unconfigured/legacy seller presentations, including receipts
that also carry the separate **EXEMPT** legend. A primary VAT sales/service
invoice is not marked as a supplementary document. The existing NON-VAT invoice
input-tax restriction remains in place.

This changes generated output only. Uploaded supplier invoices and payment-proof
files retain their original bytes, as do already-issued immutable archived PDFs.

## What is saved

- Invoice PDFs: separate immutable versions for source changes. Draft PDFs are
  marked `DRAFT - NOT ISSUED`; closed invoice versions show their status.
- Payment receipts: a separate saved PDF per collection, including partial ones.
- Refund receipts: a separate saved PDF for a payment reversal.
- Supplier invoices: the original uploaded image/PDF/TIFF is saved before linking
  it to a purchase record. Failed or uncertain record saves retain that original;
  retries reuse its acknowledged key. See [purchase attachments](purchase-invoice-attachments.md).

The new generated documents use logical keys of the form:

```text
documents/<company>/<invoice-id>/invoice/<document-uuid>.pdf
documents/<company>/<invoice-id>/payment-receipt/<document-uuid>.pdf
documents/<company>/<invoice-id>/refund-receipt/<document-uuid>.pdf
```

The existing storage facade routes them to cloud S3, local storage, or the
configured local/S3 mirror. Hybrid mode requires one acknowledged file copy;
its existing mirror queue repairs missing copies. The archive row is separate
from the file-mirror manifest. All existing file-mirror startup requirements
still apply. Generated PDFs have a 20 MiB limit; supplier originals have a 5 MiB
limit. No new environment variables are required by the document archive.

## Commit, rendering and retry behavior

`transaction_documents` holds the captured document data and a durable PDF job.
A financial transaction rolls back if it cannot capture its required documents.
Rendering and provider requests run after commit, outside accounting locks. A
committed payment is not repeated when rendering or storage is unavailable.
The UI shows the document as pending and offers PDF preparation retry.

A bounded background worker claims jobs using short database leases. Before
uploading, it checkpoints the exact rendered PDF and SHA-256 in the database.
Retries reuse those bytes and the same unique logical key rather than generating
a different document. Expired workers cannot publish completion. Ready documents
and source snapshots are protected against updates/deletion by a database trigger.
Pending PDF bytes are removed from the database after storage is acknowledged;
the snapshot, hash, size and document history remain.

The same worker runs on cloud and laptop instances; row claims coordinate their
work. Disabling scheduled business jobs on a laptop does not disable document
preparation or its per-node file-copy repair. A reachable authoritative database
is still required. This feature does not add offline database failover.

Receipt previews/downloads load the captured PDF for the selected payment. Saved
invoice previews use document history, defaulting to the latest financial source
revision rather than a later collection-balance snapshot. Preview and download
use the same bytes. Company authorization is checked on every list/download/retry;
the general upload deletion endpoint cannot delete archived documents.

## Existing records

### Printed invoice QR copies

Issued electronic invoices include a black-and-white QR at the bottom-right of
the invoice form. It opens the existing authenticated invoice lookup, using the
configured `FRONTEND_URL`. The caption says **View invoice · Sign-in required**.
It does not create a public buyer link or include a seven-day bearer token.
Drafts and supplementary payment receipts do not print an invoice QR.

An authorized document writer can save an updated copy through
`POST /api/v1/accounting/documents/:id/qr-copy`. The invoice workspace selects the
latest QR copy by default; the original remains available under **Saved version**.
Generated buyer HTML/PDF/email copies also prefer the updated captured invoice.
Existing source facts, invoice numbers, dates, amounts and original PDF objects
remain retained. Voided/refunded/cancelled copies keep their current status notice.

The document-only bulk command previews one explicit company by default:

```sh
pnpm --filter @repo/backend exec tsx -r tsconfig-paths/register \
  src/modules/document-archive/invoice-qr-refresh-command.ts \
  --expected-database DATABASE_NAME --company-id COMPANY_ID --actor-id OPERATOR
```

Add `--apply` to save the requested copies. Use the deployment's existing private
environment and browser configuration. The operator marker is recorded as such;
the command does not impersonate a user. Each invoice is locked briefly while a
new `invoice_qr_updated` snapshot is appended from retained source facts, then
rendered and uploaded outside the transaction. Repeating the operation reuses a
matching source/hash, QR destination, presentation status and rendition version.
Missing or inconsistent saved sources require review. Reported **ready** copies
have been uploaded and read back with matching size/hash; pending copies remain
retryable through document preparation. This command does not invoke invoice
posting, payments, numbering, seeds, resets, schema changes or migrations.

### Capture boundaries

The archive captures new transactions and subsequent source changes. It does
not invent historical receipt PDFs or silently backfill past payment-time
balances from today's invoice balance. Older invoices without an archive retain
a clearly labeled current preview. An older receipt without a saved PDF shows
that it has no archived document. Existing supplier attachments and canonical
QLegal PDF links remain supported. Historical backfill requires a separate
reviewed import with explicit provenance.

### Preserve current legacy invoice records explicitly

After taking and verifying a database backup and installing the archive schema,
an operator can queue a **current** snapshot of each legacy invoice that has no
invoice archive. This is a preservation of the record as it exists now, not a
reconstruction of its original issuance or any historical payment receipt.
The command does not change invoice amounts, statuses, payments, journals,
numbering, or other source records. It is not a substitute for a complete
database backup or an inventory of existing uploaded files.

The command defaults to an aggregate, read-only preview. It requires an explicit
database name and refuses a different connected database. Use the deployment's
existing private environment; do not place a database URL or credentials in the
command arguments. For example, using the existing hybrid Compose profile:

```sh
docker compose -p qaccounting-hybrid --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml \
  run --rm --no-deps -T --entrypoint node backend \
  apps/backend/dist/modules/document-archive/preserve-current-invoices-command.js \
  --expected-database accounting_pos --company-id YOUR_COMPANY_ID
```

Use the actual database and company identifier. To apply the reviewed preview,
repeat it with `--apply --actor-id OPERATOR_IDENTIFIER`. An apply requires either
`--company-id` or the explicit `--all-companies` flag; they cannot be combined.
The operator identifier is stored as provenance. The fixed document event is
`current_record_preserved`, and its creation timestamp is the current database
time. Neither field claims that the snapshot was captured at the original sale.

Each invoice is handled in a short transaction: lock its source row, recheck that
it still has no invoice archive, then call the normal immutable snapshot capture.
Concurrent command runs serialize on that row, and rerunning skips invoices
already captured. Existing archived documents remain untouched. If a capture
fails, that invoice's snapshot transaction rolls back and the command stops with
aggregate progress; earlier committed snapshots remain queued, so it can be
rerun safely. Only the command's dedicated database pool is closed.

The command reports queued snapshots, **not completed file uploads**. It does
not bootstrap the application, start financial schedulers, render PDFs, alter
storage configuration, apply migrations, or create historical payment/refund
receipts. The normally running document worker prepares the pending PDFs in the
configured storage and verifies their content. Check the queue and saved document
downloads afterward before claiming that all files are stored and viewable.

## Deploy the additive schema before the new backend

The migration creates the archive table, indexes and immutable-snapshot trigger.
It does not rewrite source invoices, payments, balances or journals. Apply only
the reviewed migration after the normal database backup/schema review; do not use
`db:fresh`, seeds or a generic reset on the existing database.

After pulling the code and building the backend image, run from the AWS repository
root with the existing root `.env` and `apps/backend/.env`:

```sh
docker compose -p qaccounting-hybrid --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml build backend

docker compose -p qaccounting-hybrid --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml \
  run --rm --no-deps -T --entrypoint node backend \
  apps/backend/dist/modules/document-archive/schema-command.js \
  --expected-database accounting_pos --apply
```

Use the actual configured database name if it differs from `accounting_pos`.
Omit `--apply` for catalog inspection without changes. The command refuses an
unexpected database and emits fixed, credential-free errors. The internal
`--inspect-configured` mode is read-only and cannot be combined with `--apply`.

Install the file-mirror manifest separately if it is not already present, as
explained in [hybrid storage](hybrid-storage.md). Build the updated web image,
then start the selected profile:

```sh
sh scripts/setup-hybrid-files.sh --target aws
# On the laptop, after its root .env is configured:
sh scripts/setup-hybrid-files.sh --target laptop
```

The wrapper verifies both schemas read-only before starting the API. It never
applies migrations automatically. Both machines sharing the same authoritative
database need the archive migration applied only once. A separate local database
or logical subscriber needs its own matching schema. Existing explicit logical
publications must also include `transaction_documents` after schema rollout.
The custom migration runner includes this migration to restore its trigger after
an ordinary schema push; starting the application does not run that runner.

## Verification

Focused tests cover invoice/payment transaction capture and rollback, distinct
partial receipts, idempotent payment retries, refund retention, byte-identical
storage retries, expired-lease fencing, tenant-scoped downloads, pending UI and
cancelled/stale exports. The opt-in native PostgreSQL harnesses use synthetic
databases and never load application env files:

```sh
python3 docker/ha/test/run-document-archive-smoke.py --pg-bin /path/to/postgresql/bin
```

After deployment, check that new invoice and receipt PDFs appear in their
respective screens. Test a small partial payment followed by another payment;
the first receipt's amount and remaining balance must stay unchanged. Do outage
rehearsals on synthetic records rather than repeating a real payment.
