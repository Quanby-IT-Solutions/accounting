# Restic reference for Quanby E-Invoicing — Version 1

Verified on 2 December 2026 against the official Restic documentation and the
official GitHub release. This reference supports the separate
[backup and recovery runbook](encrypted-backup-recovery.md); it does not authorize
database commands, a production backup/restore, remote repository access, or a
scheduled service.

## Verified tool

The current stable release checked was **Restic 0.20.0**, published
19 November 2026. The host used `darwin/arm64`. The temporary executable reported
`restic 0.20.0 compiled with go1.27.4 on darwin/arm64`.

- [Official release](https://github.com/restic/restic/releases/tag/v0.20.0)
- [Official Darwin ARM64 asset](https://github.com/restic/restic/releases/download/v0.20.0/restic_0.20.0_darwin_arm64.bz2)
- [Official SHA256SUMS](https://github.com/restic/restic/releases/download/v0.20.0/SHA256SUMS)
- [Installation and verification instructions](https://restic.readthedocs.io/en/stable/020_installation.html)

The downloaded compressed asset's SHA-256 matched its official checksum:

```text
0962c515acd9fb6937a658e9d8505200f72a6a0c6a2d334c0290b8002377dfb7
```

The decompressed executable's locally calculated SHA-256 was:

```text
9263cc41641f056b32a09ac133974bed8359d3310d2f42f9e9e46b19760d80bf
```

The executable was placed only at
`/private/tmp/qei015-tools/restic-0.20.0-darwin-arm64`; it was not installed or
vendored. **The PGP signature was not verified.** Matching SHA256SUMS establishes
download integrity against that fetched checksum, not independently verified
publisher authenticity. The installation guide describes the additional
`SHA256SUMS.asc` verification step. A deployment must obtain and verify its own
matching platform release; this temporary binary is local test tooling.

## Command behavior relevant to the wrapper

Restic's checked executable help and official manuals document these interfaces:

| Operation              | Interface                                                                        | Required interpretation                                                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository setup       | `init --json`                                                                    | Explicit setup only; do not silently initialize an unexpected repository.                                                                                             |
| Capture files          | `backup --json --no-scan --host <fixed-host> --tag capture:<capture-id> .`       | Run from the validated staging directory. Require exit zero and the final summary's full `snapshot_id`. `--no-scan` skips the size-estimation pass, not file reading. |
| Confirm snapshot       | `snapshots --json <full-snapshot-id>`                                            | Require one exact ID and expected host, tag, and source path. Never select `latest` or a short ID for recovery evidence.                                              |
| Verify repository data | `check --read-data`                                                              | The ordinary `check` does not read all data blobs. Fail on any nonzero result.                                                                                        |
| Read captured manifest | `dump <full-snapshot-id> /manifest.json`                                         | A single file is returned on stdout. Capture it privately; do not log its contents.                                                                                   |
| Recover files          | `restore <full-snapshot-id> --target <new-directory> --verify --overwrite never` | Independently require a fresh confined target. Verify restored files against the bound manifest. This restores files only, not a running database.                    |

The global `--no-cache`, `--password-file`, and `--repository-file` options are
supported. `RESTIC_PASSWORD_FILE` and `RESTIC_REPOSITORY_FILE` provide the two
file paths as environment settings. The local test used those settings with a
minimal child environment, private credential/config files outside the capture,
and a local repository path. It did not pass a password in command arguments.

Restic also supports password-command and remote backend settings; their existence
is not permission for the application wrapper to accept them. Constrain the
wrapper's subprocess environment and arguments explicitly.

Sources: [backup behavior and partial-backup exit status](https://restic.readthedocs.io/en/stable/040_backup.html),
[repository checks](https://restic.readthedocs.io/en/stable/045_working_with_repos.html),
[restore and dump behavior](https://restic.readthedocs.io/en/stable/050_restore.html),
and [command manual](https://restic.readthedocs.io/en/stable/manual_rest.html).
The checked 0.20.0 executable's `backup`, `snapshots`, `check`, `dump`, and `restore`
help supplied exact flags where the prose pages omitted them.

## Synthetic verification performed

A private temporary fixture contained four files: an explicitly fake
`database.dump` text file, two synthetic attachment files, and their manifest.
The text file was not a valid database dump. A random password file was stored
outside the captured directory with mode `0600`; temporary directories used
`0700`.

The following succeeded against one disposable local encrypted repository:

1. Initialize the repository and back up the staged fixture with JSON output.
2. Read the resulting full 64-character snapshot ID from its summary.
3. Query that exact snapshot and verify its host, capture tag, and path.
4. Run `check --read-data` and dump the captured manifest for an exact comparison.
5. Restore that exact snapshot into a new directory with `--verify` and
   `--overwrite never`, then compare every restored file's SHA-256 with its source.

The same fixture rejected a different password with exit status `12`. Its
repository files did not contain the plaintext synthetic source marker. These
checks supplement the encrypted file round-trip; they are not an independent
cryptographic audit of Restic.

For `backup .`, `snapshots --json` recorded the absolute staging directory in its
`paths` array; restored relative files appeared at the target root. The wrapper
must validate this observed distinction rather than assume `paths` contains `.`.

Local evidence was written to
`/private/tmp/qei015-synthetic-pydsw2nj/evidence.json`. It contains no repository
password. No SQL, database dump command, database restore, production file access,
remote backup destination, or service/scheduler operation was performed.

The actual `scripts/einvoice-backup.mjs` wrapper was then exercised independently
with a second disposable local repository. Its `prepare`, `backup`, and file-only
`verify` workflow passed with all four source roles declared, three synthetic
payload files, a sealed manifest, exact snapshot/capture/hash binding, and restored
file validation. The repaired-PDF role was explicitly empty. A pre-existing
restore target and a Restic secret reached through an external directory alias
were rejected. Evidence is at
`/private/tmp/qei015-wrapper-yvFsYH/wrapper-evidence.json`.
Both returned receipts retained `databaseRestoreVerified: false` and an
unverified consistency attestation.
The public CLI `verify` command also passed with the full snapshot ID, capture ID,
manifest SHA-256, and a separate fresh target. Provider credential/config paths
inside the capture were rejected before any Restic invocation, including AWS and
Google file settings; filesystem-root and sibling-path containment checks passed.

## Limits and review requirements

A successful file backup and restore does not establish that a previously
captured database dump and attachment set came from a consistent application
checkpoint. Their capture identity, completion times, manifest, hashes, and
matching source set must be supplied and reviewed separately. Do not manufacture
missing attachments or silently substitute live data.

Reject source symlinks, special files, path traversal, unexpected environment
overrides, and credential/config/output paths inside the captured tree. A restore
must bind an exact snapshot and manifest and use a fresh target; Restic's default
overwrite behavior is `always`, and `--overwrite never` alone is not a target
confinement check. Treat a partial backup (exit `3`), malformed summary, missing
snapshot, failed check, or hash mismatch as failure. Expose sanitized results;
retain raw subprocess output only in appropriately protected local evidence.

This fixture does not prove daily execution, offsite survival, credential recovery,
database restorability, deployment-specific five-year retention, or an eight-hour
RTO / 24-hour RPO. Those require separately authorized operational evidence and
measured restore drills. No pruning or snapshot-deletion policy is enabled here.
