# Encrypted backup and recovery operations

This runbook supplies a file-only Restic wrapper and **disabled examples**. No production schedule or repository was installed, and no production storage operation, database export or operational recovery drill was executed by this change; a synthetic local Restic fixture was exercised separately. The targets are **RPO: 24 hours** and **RTO: 8 hours**. They are not measured results.

The source is the **whole shared database**, including its existing schema and non-invoice records, plus matching original PDFs, repaired PDF objects and all attachments. An invoice-only interface does not reduce the recovery scope. Archive retention targets and public buyer-link expiry are separate; see [archive retention and access](archive-retention-policy.md).

The separate [Restic reference and synthetic fixture evidence](einvoice-backup-restic-reference.md) records verified command behavior and local file round-trip limits. That fixture did not validate a database export, deployed repository, key-recovery process or recovery-time objective.

## Isolated encrypted recovery test

The opt-in integration test creates a synthetic database in embedded PostgreSQL
and a disposable local encrypted Restic repository. It restores the database
image into a fresh instance, queries the saved invoice and audit rows, and checks
the restored original PDF, repaired PDF, and attachment against the fixture.
It uses a verified local Restic executable and runs without application or
production credentials.

```sh
EINVOICE_TEST_RESTIC_BIN=/absolute/path/to/restic \
  node --test scripts/__tests__/einvoice-backup.test.mjs
```

Keep the test diagnostic with the snapshot ID, manifest SHA-256, verified
document counts, capture age and elapsed fixture restore time. Use the operational
recovery drill below to measure deployment RTO and RPO, verify application
access, and exercise the escrow procedure.

## Approval and ownership before activation

Assign named owners and record their approval references before enabling the example:

| Responsibility                 | Required decision/evidence                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Capture operator and reviewer  | Authorized full shared-database export and complete object inventory; write-quiescence/consistency method and capture boundary.                              |
| Backup operator                | Reviewed Restic binary/version, repository provisioning, protected configuration, daily execution and nonzero-exit monitoring.                               |
| Storage owner                  | Offsite location and independent redundant copy, access separation, capacity/growth alerts, lifecycle and retention protections. Deployment remains pending. |
| Two independent key custodians | Separately protected escrow copies, identity/access verification, recovery owner and a witnessed key-recovery test.                                          |
| Recovery operator and reviewer | Approved isolated environment, source-to-restored-object mapping, database validation, application access checks and timed drill.                            |

The wrapper neither creates a repository nor produces the database dump. Source creation is a separately authorized operation with its own reviewed procedure; no database export, connection, restore or SQL commands are provided here. Do not substitute the older application-connected storage-backup commands for this file-only workflow.

## Prepare a consistent joint capture

1. Authorize a maintenance/capture boundary. Stop or fence every writer that can change the shared database or file references, including other applications, workers, uploads, invoice capture/repair and synchronization. Alternatively, have the operator document and prove a database/object consistency method. A database timestamp alone does not establish joint consistency.
2. Using the separately approved source procedure, export the **full shared database** and collect all matching original PDFs, repair generations and attachments. Resolve every saved file/object reference and preserve its key/version mapping and expected SHA-256. Include supporting configuration needed for isolated recovery through a separately protected secret-recovery process; do not place repository/password secret files in the capture.
3. Assign one capture UUID and the actual UTC capture boundary from that operation. Record operator/reviewer identities, start/end, writer control, database export identity, complete object inventories, any explicitly empty category and unresolved references in the consistency reference. Missing objects or unresolved consistency are a failed capture, not a successful backup. Do not relabel an old export with today's timestamp.
4. Place the already-prepared local sources in a private staging area and review a source plan of this shape. Each of the four roles is required exactly once; an empty directory is acceptable only when the operator has verified that category is genuinely empty.

```json
{
	"version": 1,
	"databaseScope": "full-shared-database",
	"sources": [
		{ "role": "database", "path": "/private/staging/shared-database.dump" },
		{ "role": "original-pdfs", "path": "/private/staging/original-pdfs" },
		{ "role": "repaired-pdfs", "path": "/private/staging/repaired-pdfs" },
		{ "role": "attachments", "path": "/private/staging/attachments" }
	]
}
```

The following are command templates for an authorized operator, not commands run against production by this change. Paths must be private absolute paths. The target must be new. `CAPTURED_AT` is the real capture boundary in canonical UTC ISO format with milliseconds, such as `YYYY-MM-DDTHH:mm:ss.sssZ`; `CONSISTENCY_REFERENCE` identifies the reviewed evidence, not a claim inferred by the tool.

```sh
node scripts/einvoice-backup.mjs prepare \
  --sources "$SOURCE_PLAN" \
  --target "$NEW_PREPARED_CAPTURE" \
  --capture-id "$CAPTURE_ID" \
  --captured-at "$CAPTURED_AT" \
  --consistency-reference "$CONSISTENCY_REFERENCE"
```

`prepare` copies and hashes prepared files, then seals the private capture with owner-read-only files (`0400`) and owner-read/search directories (`0500`). Backup rejects writable capture files. Its `manifest.json` binds the capture ID/time, full shared-database scope, exact directory list, file roles, relative paths, byte lengths and SHA-256 values. The database file must be nonempty. `consistencyAttestation.status: "unverified"` is deliberate: the wrapper cannot prove that source exports were complete, mutually consistent or restorable. Keep the reviewed reference and object mapping with the recovery evidence. Never modify a prepared capture to make a retry appear current.

## Secrets and encrypted repository

Install a reviewed Restic binary separately and set `EINVOICE_RESTIC_BIN` to its absolute path. Record the approved version and validate its official release checksum/signature through the software-supply procedure. [Restic installation and release verification](https://restic.readthedocs.io/en/stable/020_installation.html)

`RESTIC_REPOSITORY_FILE` and `RESTIC_PASSWORD_FILE` must refer to nonempty, owner-only `0600` regular files outside all capture/restore trees. Protect parent directories and the operator environment; examples contain paths only. Keep repository URIs, passwords and storage credentials out of command arguments, shell tracing, source control, logs, job emails and evidence attachments. Do not use `set -x` or print the environment. Storage authentication must be provisioned separately through the approved credential mechanism; the example does not configure a provider.

Use a strong cryptographically random repository password. Loss of all usable repository passwords/keys makes recovery impossible. Keep two independently protected escrow copies under separate custodians, outside the application host and repository failure domain. Record a recovery owner and escalation path. A witnessed recovery test must prove the escrowed secret can unlock the intended repository; a checkbox that a key file exists is insufficient. Restic supports multiple passwords/keys, but adding or rotating keys requires a separately authorized repository operation. [Restic password and key guidance](https://restic.readthedocs.io/en/stable/070_encryption.html)

Repository provisioning, offsite/redundant storage, retention/lifecycle, capacity and recovery access are **pending operational decisions**, not delivered infrastructure. The wrapper exposes no `init`, `forget`, `prune` or deletion action. Do not attach a purge job to these examples. Encrypted repository contents and SHA-256 checks do not independently guarantee immutable storage or future availability. [Repository preparation](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

## Daily operation and monitoring

After approvals, the operator may adapt [the private environment example](../ops/e-invoicing-backup/env.example), [daily script](../ops/e-invoicing-backup/daily.example.sh) and [commented cron example](../ops/e-invoicing-backup/cron.example). Nothing sources the example configuration automatically. Do not install or run the schedule as part of reviewing this change.

The example refuses to run unless explicitly enabled. It rejects absent, malformed, future-dated or stale captures before calling `backup`. Its default maximum source age is 23 hours and cannot be raised beyond 24 hours. The wrapper then revalidates the capture manifest/checksums before encrypting it as one Restic snapshot:

```sh
node scripts/einvoice-backup.mjs backup --capture "$PREPARED_CAPTURE"
```

Capture creation is not a cron pre-step implemented here. An authorized source operator must prepare a fresh consistent capture before every backup window. Missing or stale capture, incomplete Restic backup, credential failure, integrity failure and any other nonzero exit must alert the responsible operator through a separately configured monitoring system. Do not convert a disabled job, Restic warning or partial run into success. Restic exit `3` remains a failure even if it created a snapshot; the wrapper does not automatically delete that snapshot. Do not automatically retry a source-creation operation or silently substitute another directory.

A successful wrapper receipt identifies `snapshotId`, `captureId`, `manifestSha256`, file count and byte count. Preserve that receipt with the source attestation in an access-controlled evidence store; filenames and metadata may be confidential. `databaseRestoreVerified: false` means exactly that. A successful file backup is not an application restore result. [Restic backup exit codes](https://restic.readthedocs.io/en/stable/040_backup.html)

Monitor the age of the **latest jointly consistent, successfully backed-up and recoverable capture**, not just the last job finish time. Plan the daily capture/backup window with processing and failure-response time before the 24-hour recovery-point deadline; a once-daily cron line alone does not prove the RPO. An old capture encrypted today is still an old recovery point. Completion, freshness, last verified restore, capacity and unacknowledged failures need owned alerts; the alert destination and service remain unconfigured.

## File-only verification and recovery drill

Given the exact full snapshot ID, capture ID and manifest hash from the protected receipt, the wrapper's `verify` and `restore` actions both perform a full Restic data check, restore into a **new private target**, verify the restored manifest and every file's bytes/hash, and seal that target read-only. They do not connect to PostgreSQL or import anything into an application.

```sh
node scripts/einvoice-backup.mjs verify \
  --snapshot "$FULL_SNAPSHOT_ID" \
  --capture-id "$CAPTURE_ID" \
  --manifest-sha256 "$MANIFEST_SHA256" \
  --target "$NEW_PRIVATE_TEMP_TARGET"
```

Use a newly allocated temporary fixture directory for implementation tests, never an existing application/data path. A real operational restore needs an approved isolated environment with isolated credentials and controlled outbound integrations. File verification and the Restic check must complete successfully, but they do not validate database import, file-reference mappings, authorization or readable invoice PDFs. [Restic repository checks](https://restic.readthedocs.io/en/stable/045_working_with_repos.html#checking-integrity-and-consistency) and [restore verification](https://restic.readthedocs.io/en/stable/050_restore.html)

For a separately approved recovery drill:

1. Start the recovery clock at the recorded recovery decision/incident boundary, **before provisioning**, and document the isolated target approval. Record phases and elapsed time without resetting the clock between steps.
2. Recover the repository secret through the two-custodian procedure. Restore the full selected capture and validate hashes against its manifest and independently retained source inventories.
3. Under the separately reviewed database procedure, restore the full shared database into the isolated target. Validate actual import completion, schema/data/sequence consistency and representative source facts. Do not use production connections or send test email/BIR traffic.
4. Restore all original/repaired PDF objects and attachments with their saved key/version mappings. Validate critical stored-document hashes against database/archive evidence and exercise authorized application retrieval of the same saved bytes. Inspect representative original and repaired PDFs; a file with the expected extension is not enough.
5. Verify application sign-in, appropriate read-only access, company/branch access boundaries and denial of foreign documents. Recheck that recovered snapshots and official numbers were not rewritten. Include legacy/manual-source and attachment samples where present.
6. Stop the clock only after the database, objects and **verified application access** are usable. Record total elapsed time (target 28,800 seconds), capture age/data-loss interval (target at most 86,400 seconds), blockers and reviewer acceptance. A fast encryption/fixture round-trip cannot satisfy these targets by itself.

Copy [the pending recovery evidence template](../ops/e-invoicing-backup/recovery-drill.example.json) into a protected evidence location and fill it only from observed results. Record actual critical PDF hashes, database-restore validation, key-recovery proof and reviewer references. Keep unperformed fields `null`/`pending`; never turn example values into production evidence. RTO/RPO can be marked achieved only after the complete timed drill and recovery-point validation are reviewed. Failed or partial drills remain failed/partial and require an owned follow-up.
