# Seed invoices from a CAS backup

The default database seed now imports existing invoices from a PostgreSQL plain-text backup. It reads only whitelisted COPY data; it never executes the backup's SQL, ALTER statements or psql commands. Keep the backup and generated reports outside Git.

```sh
# Read-only plan and conflict checks.
pnpm --filter @repo/db seed --cas-backup /path/to/backup.sql --report-file /private/tmp/cas-invoice-import.json

# Apply the same records to the explicitly named invoicing database.
pnpm --filter @repo/db seed --cas-backup /path/to/backup.sql --report-file /private/tmp/cas-invoice-import.json --apply --expected-database invoicing
```

`seed:cas-invoices` is an explicit alias. `seed:invoicing --credentials-file PATH` still creates the separate seven-account demo setup when needed.

Original company UUIDs, registered identities, invoice IDs, printed numbers, dates, statuses, amounts, payments and archived snapshots are retained. Setup IDs that overlap demo records are mapped into a separate numeric range. The import copies only the original journal and book records needed by those invoices; it does not issue new invoices, post new journals, send email or enqueue BIR submissions. Conflicting target identities abort the transaction.

Imported clients appear under the existing platform administrator for management. Their original company identities remain separate; original management relationships are recorded in the import report. Original user IDs and names remain available for attribution, but those archived users are suspended and no passwords, login accounts or sessions are imported. Use the existing platform administrator to enter an imported client and provision its current team.

Original home-company accounts can also be restored explicitly after their matching invoice import:

```sh
# Inspect first; repeat --company-id for each chosen original company.
pnpm --filter @repo/db seed:cas-accounts --cas-backup /path/to/backup.sql --report-file /private/tmp/cas-restored-accounts.json --company-id ORIGINAL_COMPANY_UUID

# Restore the reviewed selection without resetting its passwords.
pnpm --filter @repo/db seed:cas-accounts --cas-backup /path/to/backup.sql --report-file /private/tmp/cas-restored-accounts.json --company-id ORIGINAL_COMPANY_UUID --apply --expected-database invoicing
```

This restores only users whose original home company matches the explicit selection. Existing compatible credential hashes and password history are retained; old sessions, reset tokens, OAuth tokens, managed-client memberships and platform grants are excluded. Original role/admin flags, suspensions, locks and required password changes remain in force. Administrators access their own company's branches; staff without an original branch are assigned the unique active head office. Legacy page grants are limited to the current invoicing route catalog. Source or destination MFA enrollment requires a separate restoration rather than being disabled.

The account command requires the original invoice import and its recorded branch mappings. Conflicting current account/security state aborts the transaction. Its separate completion marker makes an identical rerun a no-op, preserving later passwords, roles and branch assignments. Private reports contain identities and restriction summaries, never password hashes or tokens.

The private report records source SHA256, selected counts, ID mappings, derived ownership/branch metadata and existing evidence gaps. A completed source hash is recorded in `invoicing_seed_imports`; rerunning that backup is a no-op and preserves later collections and edits. Counters and database sequences only advance.

An embedded PDF must match its recorded byte size and SHA256 before importing. Cloud storage references remain references: the SQL backup alone does not contain those external files. The importer preserves immutable snapshots and PDF content rather than rewriting them. Existing rows with missing journal evidence or no branch remain explicitly reported for review.
