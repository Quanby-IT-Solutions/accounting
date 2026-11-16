# Accounting override delete

In the intended company workspace, open a record's **Override delete** action in
Source Documents, Payments, Books, General Journal or General Ledger. Books and
General Ledger expose the button inline. This action requires current
company-administrator authority; an Accountant assignment or a role label alone
does not grant access. A firm administrator must first select an authorized
managed client. The preview and confirmation stay bound to that workspace and the
authenticated user. The supporting REST endpoint is
`/api/v1/accounting/override-delete`; there is no separate frontend page.

Select the source record and review its complete affected-record preview. Supply
the reason and type the requested reference exactly before confirming. A changed
source/dependency, changed workspace or stale preview requires a new preview;
confirmation does not silently expand the deletion. The operation either commits
the reviewed company-scoped changes together or rolls them back.

Supported starting records are sales/service invoices, purchase invoices,
purchase orders, incoming receipts, outgoing payments, book entries and journal
entries. A generated book or journal entry resolves to its actual originating
transaction, so review the whole preview before confirming. Document numbering
counters are not rewound. Manually entered references may be reusable after
deletion, depending on the source module's validation.

Deletion is blocked for purchase orders with linked purchase invoices; issued
adjustment evidence; integrated QLegal invoices; closed POS/Z-reading invoices;
withholding, EWT/BIR-report, bank or tax-computation links; and unsupported or
shared accounting relationships. Saved report snapshots remain with a warning.
Unknown ownership/provenance, inconsistent legacy balances, unexpected foreign
keys or custom mutation triggers also require review before deletion can proceed.

The override-delete feature removes explicitly reviewed source records and their
linked accounting records. Existing `transaction_documents` rows remain immutable
evidence: their IDs, original invoice/payment IDs, snapshots, PDF bytes/hashes,
storage keys and creation history are retained. Source IDs become provenance
values after their source is deleted. Company ownership remains protected by the
existing company foreign key and normal application authorization.

The targeted migration removes only the two restricting source foreign keys from
`transaction_documents.invoice_id` and `payment_id`. It matches actual constraint
columns and known source tables, independently of constraint names, and refuses
unexpected/composite/invalid constraint shapes. It does not modify document/source
rows, disable triggers, change the immutable snapshot function, remove the company
foreign key, or grant broader database permissions. The existing archive worker
and immutable-document rules remain in effect. Existing files and security audit
history are retained; this operation does not purge S3, local files or backups.

Issued adjustment documents still prevent override deletion of their source.
Reviewed tax records, unsupported links, foreign-company references and uncertain
legacy ownership must be resolved through their supported workflows. Do not use
override delete to erase reviewed returns/certificates, audit history or retired
accounting evidence. This feature does not make every generated tax record
deletable, reopen closed accounting periods, or manufacture replacement balances.

## Manual schema rollout

Back up the intended database using the deployment's established procedure before
schema maintenance. Deploy both updated backend and web images using the existing
reviewed production rollout. Then run the targeted command inside the **new**
backend container using its existing private configuration. No database URL or
credentials belong in command arguments or copied logs. The example uses
`accounting_pos`; independently verify the connected database and replace that
name if your deployment differs.

For the existing AWS hybrid deployment:

Use the `qaccounting-hybrid-backend` container and all three Compose files below.
If the old `turbo-template-backend`/web stack or `accounting-gateway-1` still serves
the public app, follow the [legacy-to-hybrid cutover](hybrid-targets.md#switch-the-public-app-from-the-legacy-stack)
first. Keep one application writer stack active. Base-only Compose commands can
restart the older cloud-only stack and do not deploy this hybrid feature.

```sh
cd ~/accounting
git switch prod
git pull --ff-only origin prod
qcas() {
  docker compose -p qaccounting-hybrid --env-file .env \
    -f docker-compose.yml -f docker-compose.hybrid.yml \
    -f docker-compose.hybrid.aws.yml "$@"
}
qcas build backend web
sh scripts/setup-hybrid-files.sh --target aws --no-build

# Catalog-only inspection in an enforced read-only transaction.
qcas exec -T backend node \
  apps/backend/dist/modules/v1/accounting-override-delete/schema-command.js \
  --expected-database accounting_pos

# Explicit schema-only apply after reviewing the inspection and backup.
qcas exec -T backend node \
  apps/backend/dist/modules/v1/accounting-override-delete/schema-command.js \
  --expected-database accounting_pos --apply
```

Inspection reports `migration-required` and exits nonzero while either source FK
still blocks source deletion. Apply uses one bounded transaction, rechecks the
connected database, validates the existing archive schema and exact immutable
guard, removes only the reviewed FKs, verifies retention readiness, and commits.
Any compatibility failure rolls back. Repeating a compatible apply reports
`applied: false`; it does not rewrite business or archive records.

The reviewed SQL is
`packages/db/src/migrations/20261116160000_override_delete_archive_retention.sql`.
Do not use seeds, `db:fresh`, a broad schema push, disabled triggers or a replica
session to enable this feature. Application preview/execute only inspect readiness
and never apply DDL. A source with archived documents remains blocked until the
required migration is installed; then obtain a new deletion preview.

The older archive installer defines its FKs only inside `CREATE TABLE IF NOT
EXISTS`. Running that installer again against this existing table does not restore
the removed source FKs. Its immutable function body remains exactly unchanged and
passes the existing archive compatibility inspection. Restoring the old FKs later
requires separately reviewing retained documents whose sources have been deleted;
they cannot be reintroduced by assuming every source still exists.

## Synthetic PostgreSQL verification

The integration test accepts only an explicit loopback test port, creates a fresh
synthetic database, and removes that database afterward. It never reads `.env` or
a deployment `DATABASE_URL`. Against a temporary local PostgreSQL16 container:

```sh
OVERRIDE_DELETE_TEST_PORT=YOUR_LOCAL_TEST_PORT pnpm --filter @repo/backend exec \
  node --import tsx --test ../../scripts/__tests__/override-delete-archive-retention.postgres.test.mjs
```

It verifies retained rows, IDs, snapshots, PDF bytes and immutable-function body
before/after migration and parent deletion; company isolation; normal mutation
protection; wrong-database rejection; idempotence; old-installer compatibility;
and rejection of unexpected source FK targets. These checks operate only on
synthetic local data. Implementing and testing this feature does not delete any
production records or apply the production migration.
