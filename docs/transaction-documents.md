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

This change captures new transactions and subsequent source changes. It does
not invent historical receipt PDFs or silently backfill past payment-time
balances from today's invoice balance. Older invoices without an archive retain
a clearly labeled current preview. An older receipt without a saved PDF shows
that it has no archived document. Existing supplier attachments and canonical
QLegal PDF links remain supported. Historical backfill requires a separate
reviewed import with explicit provenance.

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
