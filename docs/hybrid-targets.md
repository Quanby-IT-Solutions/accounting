# AWS and laptop hybrid profiles

The AWS and laptop profiles use the same hybrid file-storage implementation with
separate public URLs, container/image names and local storage locations. Their
root `.env` remains private on each machine. Neither profile creates database replication or
enables automatic database failover by selecting a target.

| Setting                   | AWS                                     | Laptop                            |
| ------------------------- | --------------------------------------- | --------------------------------- |
| Private env file          | Root `.env` on AWS                      | Root `.env` on the laptop         |
| Template                  | `.env.hybrid.aws.example`               | `.env.hybrid.laptop.example`      |
| Public app origin         | `https://qaccounting.quanbyit.com`      | `http://localhost:3001`           |
| Authentication policy     | Cloud (existing Google/Gmail)           | On-premise (HTTP local cookies)   |
| Scheduled business jobs   | `BACKGROUND_JOBS_ENABLED=true`          | `BACKGROUND_JOBS_ENABLED=false`   |
| Compose project           | `qaccounting-hybrid`                    | `qaccounting-hybrid-laptop`       |
| Local uploaded files      | `/data/qcas/uploads-browser` bind mount | Project-owned Docker volume       |
| Recovery bundles          | `/data/qcas/backups` bind mount         | Explicit operator export only     |
| New file write acceptance | Verified local copy is required         | Either provider, with repair      |
| Optional local PostgreSQL | `/data/qcas/postgres` bind mount        | Project-owned Docker volume       |
| Authoritative database    | Existing configured remote writer       | Existing configured remote writer |

The laptop profile has no Linux `/data` requirement. Docker Desktop stores its
named volumes in the Docker-managed virtual disk. Keep those volumes across
container rebuilds; removing them removes the laptop's local copies. The laptop
profile binds the gateway to loopback by default. Its web image is built for
`localhost`, so public browser API/auth requests remain on the laptop's origin.

The AWS profile preserves the existing nginx frontend/API upstreams on ports 3001
and 3000. Its loopback gateway binding does not change the public HTTPS domain.
AWS and laptop can use the same ports on different computers. Two stacks cannot
bind those same ports simultaneously on one Docker host.

## Private settings

Merge the hybrid settings into the existing root `.env` on each intended machine
from its existing `apps/backend/.env`. The helper updates the selected target's
managed settings, preserves unrelated root settings and existing private tokens,
and creates missing local-storage/database-target passwords. It writes privately
and never prints the contents. No new env file is required:

```sh
# Run from apps/backend with the repository dependencies installed.
node --import tsx src/modules/hybrid-configuration/env-command.ts --target aws --root ../..
# On the laptop, select laptop instead.
node --import tsx src/modules/hybrid-configuration/env-command.ts --target laptop --root ../..
```

After building the backend image on AWS, the same helper is available without
installing Node on the host. Run from the repository root; the host-user option
keeps the generated file owned by your current user:

```sh
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" \
  --volume "$PWD:/workspace" --entrypoint node backend \
  apps/backend/dist/modules/hybrid-configuration/env-command.js \
  --target aws --root /workspace
```

Both commands use that machine's repository-root `.env`. The AWS and laptop
settings belong to different computers; do not copy the laptop origin/node ID
over the AWS configuration. When root `.env` has no storage-node identity, the
helper imports the matching existing legacy profile (`.env.hybrid.aws` or
`.env.hybrid` for AWS, `.env.hybrid.laptop` for a laptop), retaining its stable
identity and private tokens. Once root has an identity, selecting the other
deployment mode is refused rather than reassigning that local file store.
Older separate hybrid env files remain optional:
select one explicitly with `--env-file PATH` if retaining it. Ensure such a file
has its stable, unique `STORAGE_MIRROR_NODE_ID` and the target's correct
`BACKGROUND_JOBS_ENABLED` value. Keep existing private tokens and do not replace
the complete root `.env` with an example file.
Use the root `.env` with the setup commands below. Keep the existing application secrets
in `apps/backend/.env` and the existing `apps/web/.env` file. Compose supplies the
correct public URL, API URL, production runtime, database and file settings over
those files, so no manual secret duplication into a frontend env is needed.
Only values with a `NEXT_PUBLIC_` prefix may be exposed to the browser; never
add database, local-storage, OCR or AWS credentials to the frontend env.

The helper retains the existing reviewed PostgreSQL TLS compatibility setting.
A copied `no-verify` value preserves encrypted connectivity without certificate
verification; provision the trusted database certificate before moving that
deployment to `verify-full`. It does not silently downgrade plaintext remote
connections into an accepted production configuration.

Use the private configuration helper, or merge the appropriate example's settings
into the existing root `.env` without replacing unrelated settings. Supply
the current remote database URL and a direct/session URL for the same writer,
private OCR and local-file tokens, and the reviewed database TLS mode. The helper
fills blank optional hybrid placeholders from `.env.example`; no additional env
file is required. Existing S3 credentials, bucket and authentication secret remain
in `apps/backend/.env`.
All app instances sharing the auth tables must use the **same existing**
`BETTER_AUTH_SECRET`; an unrelated laptop secret can break shared sessions and
stored two-factor material. Transfer that existing secret privately rather than
generating a new one for a connected laptop.
Do not paste credentials into chat or commit private env files.

AWS uses `DEPLOYMENT_MODE=cloud` to preserve its current Google authentication,
Gmail delivery and password-check behavior. The laptop uses
`DEPLOYMENT_MODE=onpremise`, which supports HTTP cookies for its explicit
`http://localhost:3001` origin and requires an explicit SMTP host for mail.
The optional root `HYBRID_SMTP_HOST`, `HYBRID_SMTP_PORT` and
`HYBRID_SMTP_SECURE` settings override the backend's existing `SMTP_*` values
only when `HYBRID_SMTP_HOST` is nonempty. Sender/password settings remain in
`apps/backend/.env`. For existing Gmail credentials, the private helper can
explicitly select `smtp.gmail.com`, port `465`, secure `true` on the laptop.
Gmail and any other Internet mail provider still require Internet access;
offline mail delivery requires an independently configured LAN relay.

`STORAGE_MIRROR_NODE_ID` identifies one independent local file store. Keep it
stable across restarts and use a different value for every laptop/AWS disk. The
private helper generates a stable laptop ID; replace `laptop-CHANGE_ME` before a
manual setup. An AWS/laptop pair must not share the same local-copy identity.
Instances sharing the same manifest database must use the same S3 bucket and
endpoint, since the cloud copy belongs to that shared storage destination. The
backend records and checks a credential-free destination fingerprint before S3
operations. A mismatching node can still use its local provider, but cannot
publish evidence about a different bucket. Do not change bucket/region/endpoint
without a reviewed migration of the shared cloud destination.

Changing a profile's `APP_URL` requires rebuilding that profile's web image.
Do not point a laptop frontend at the AWS public app origin unless deliberately
configuring DNS/TLS and shared browser-auth behavior.

A laptop connected to the same authoritative database is another application
instance for that database, not an isolated development dataset. Use a dedicated
test database for isolated development work. Set `BACKGROUND_JOBS_ENABLED=true`
on exactly one application instance for a shared database. AWS owns the automatic
X-reading refresh, Z-reading close and dormant-account suspension/notification
jobs by default. The laptop defaults to `false`, so those schedules do not write
or publish duplicate notifications. Manual accounting actions and each node's
file-copy repair remain enabled. Changing business-job ownership requires an
explicit operator action; this flag does not elect a leader during an outage.

## Start the selected file-storage profile

Apply the explicit manifest schema only after the database backup/schema review
in [hybrid-storage.md](hybrid-storage.md). The setup wrapper performs read-only
schema inspection; it never seeds or changes the database schema automatically.
The current schema is version 2. The explicit `schema-command.js --apply` installs
the schema on a new manifest or upgrades the compatible version-1 schema while
preserving its file generations and pointers. Review and apply it once on the
shared authoritative database before either updated node starts. Each node then
tracks its own local availability and provider retry history. It never assumes
that the other machine's disk is its own local copy.
Stop all version-1 backends before upgrading, and start the correctly configured
AWS backend first so it establishes the shared S3 destination before laptops
join. A version-1 manifest did not record its bucket/endpoint, so the first
version-2 cloud operation establishes that identity; later mismatches are blocked.
Before starting either updated backend, also apply the reviewed
[transaction-document archive migration](transaction-documents.md) explicitly on
the shared writer. This schema stores the invoice/payment snapshots and durable
PDF preparation queue. The wrapper checks both schemas read-only before starting
the API; a missing archive schema stops startup without applying it automatically.
Then run the profile on the intended machine:

```sh
# AWS; complete the readable-storage migration below before first startup.
# Keep this value exported for prep, migration, setup and later Compose commands.
export QCAS_BROWSE_GID="$(id -g ubuntu)"
sh scripts/prepare-data-disk.sh --readable-uploads --check
sh scripts/setup-hybrid-files.sh --target aws

# Laptop; reads this computer's root .env and uses Docker-managed file volumes.
sh scripts/setup-hybrid-files.sh --target laptop
```

Use `--no-build` only with the corresponding images and OCR cache already
prepared. Both targets default to the repository-root `.env`, even when the
wrapper is invoked from another working directory. Use
`--env-file /absolute/private/path` for an optional separate profile; explicit
relative paths resolve from the caller's working directory. The wrapper uses the
same project/files for every command.
AWS commands include `docker-compose.hybrid.aws.yml` after the base and hybrid
files; the wrapper adds it automatically. It binds private recovery bundles to
`/data/qcas/backups` and requires successful local writes. AWS setup verifies the
actual mounted disk before invoking Docker, requires a validated readable-store
migration marker, and waits for the local file service
to become healthy. A setup failure can leave the API online with uploads blocked;
restore the disk/service and retry the same command. Laptop commands do not
include this overlay or require a Linux data mount.

Before relying on automatic restarts on AWS, the engineer must verify the
actual data-volume UUID in `/etc/fstab` and install/reconcile the Docker
mount-ordering drop-in in [the storage rollout guide](hybrid-storage.md). Its
`RequiresMountsFor=/data` and `ConditionPathIsMountPoint=/data` checks gate all
host Docker workloads. Installing it with `systemctl daemon-reload` does not
restart Docker immediately; plan any restart separately. Direct base-only Compose
commands and Docker restart policies do not execute the wrapper's disk check.

The old application backend and its schedulers must be stopped during the
planned cutover before replacing an existing stack on the same ports. Pause every
old cloud-only writer too; an older backend does not enforce the new local-copy
policy or add legacy writes to the mirror queue.

### Switch the public app from the legacy stack

The `accounting` and `qaccounting-hybrid` projects have separate Docker networks.
Starting a private hybrid backend does not move public traffic from
`accounting-gateway-1`. Both public ports must belong to the hybrid gateway, whose
web service proxies API requests to its own mirror-enabled backend. A cloud-only
legacy reader cannot resolve new mirror generation keys. AWS setup refuses a
running, paused or restarting legacy backend/web or gateway from the known `accounting` project and
prints the containers to stop; it never stops them automatically. Other projects
and stopped rollback containers are not blocked.

For the confirmed legacy container names below, build before the maintenance
window. Keep the existing private environment and migrated readable root. These
schema commands inspect only; do not add `--apply` for this routing cutover:

```sh
export QCAS_BROWSE_GID="$(id -g ubuntu)"
qcas() {
  docker compose -p qaccounting-hybrid --env-file .env \
    -f docker-compose.yml -f docker-compose.hybrid.yml \
    -f docker-compose.hybrid.aws.yml "$@"
}
sh scripts/prepare-data-disk.sh --readable-uploads --check
qcas config --quiet
qcas build backend web
qcas run --rm --no-deps --pull never -T --entrypoint node backend apps/backend/dist/modules/storage-mirror/schema-command.js
qcas run --rm --no-deps --pull never -T --entrypoint node backend apps/backend/dist/modules/document-archive/schema-command.js --inspect-configured
qcas up -d --no-deps --no-build --pull never --wait --wait-timeout 60 local-files
docker inspect accounting-gateway-1 turbo-template-web turbo-template-backend --format '{{.Name}} image={{.Image}}'
```

Pause integrations and every old writer/scheduler. Stop only the identified old
application containers; keep them, their images, database, files and volumes for
rollback. Stop any separately identified old OCR worker too if replacing it:

```sh
docker stop accounting-gateway-1 turbo-template-web turbo-template-backend
sh scripts/setup-hybrid-files.sh --target aws --no-build
qcas up -d --no-deps --no-build --pull never --wait --wait-timeout 120 backend local-files
# Recreate even if an earlier hybrid gateway was created without published ports.
qcas up -d --no-deps --no-build --pull never --force-recreate gateway
qcas ps
docker ps --filter label=com.docker.compose.project=qaccounting-hybrid --filter label=com.docker.compose.service=gateway --format 'table {{.Names}}\t{{.Ports}}'
curl --fail --silent --show-error http://127.0.0.1:3001/api/v1/health
```

Confirm the hybrid gateway publishes host ports `3000` and `3001`, then test the
public app, an existing invoice PDF and a new upload/download. Do not rerun the
base-only `docker compose up` or `build-production-images.sh` for this hybrid
deployment; they can revive the cloud-only stack. Keep using all three files and
the `qaccounting-hybrid` project.

If cutover fails before acceptance, stop **all** hybrid application writers and
its gateway before restarting the preserved legacy app:

```sh
qcas stop gateway web backend ocr-worker
docker start turbo-template-backend turbo-template-web accounting-gateway-1
```

Restart a separately stopped old OCR worker by its inspected name if needed.
This reverses routing, not database changes. If the hybrid app accepted new file
writes, keep users paused and reconcile those mirror generations before allowing
legacy writes: the cloud-only app cannot read them automatically. Do not remove
containers, volumes, the readable store or the legacy backup to perform rollback.

The exact laptop file-only Compose command, useful for logs and status, is:

```sh
docker compose -p qaccounting-hybrid-laptop --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml \
  -f docker-compose.hybrid.laptop.yml ps
```

File mode attempts local storage and S3 and retries pending copies. The laptop
accepts either provider; the AWS overlay requires the local copy before publishing
a successful upload. Database authorization and the manifest still require an
available authoritative writer. Starting this profile does not yet provide
accounting writes while that database is unreachable.

## Save existing data on the AWS disk

Run the explicit export from the checked-out repository on the AWS VM. Before
installing or upgrading mirror schema, use the database-only bootstrap command
below with the newly built backend image. The full file-copy mode requires the
mirror schema to be installed and the updated hybrid local file service healthy.
The wrapper uses the same private root `.env` and the same three AWS Compose
files; it never changes the database connection, starts PostgreSQL, seeds records,
or applies database migrations.

```sh
# Before mirror schema installation: a database-only bootstrap recovery copy.
sh scripts/save-current-data-local.sh --database-only
sh scripts/save-current-data-local.sh --database-only --execute --run-id before-mirror-20261112

# After schema setup/local service readiness: inspect the full recovery plan.
# This does not create a recovery bundle or copy files.
sh scripts/save-current-data-local.sh

# Save a consistent database dump and backfill verified local file objects.
sh scripts/save-current-data-local.sh --execute --run-id current-data-20261112

# Continue an interrupted run using its saved report/checkpoint.
sh scripts/save-current-data-local.sh --execute --resume current-data-20261112
```

An optional leading `--env-file /absolute/private/path` selects an existing private
AWS profile. The wrapper fixes its output to `/data/backups` inside the container,
which is `/data/qcas/backups` on the VM; it refuses output-path overrides and an
absent or boot-filesystem `/data` mount before Docker or export work begins.
Existing recovery bundles are not overwritten. Run IDs identify private folders;
keep their reports and the database archive together. A full bundle contains:

```text
/data/qcas/backups/<run-id>/
  database-*.dump            PostgreSQL custom-format recovery archive
  files/<sha256>.blob       Independent verified file bytes
  report-*.json              Run result, inventory, issues and restore mapping
  checkpoint.json            Resume state and latest result
```

The runtime copy is also backfilled under `/data/qcas/uploads-browser` through the proper
local driver. The independent `files` folder protects the recovery bundle from a
later runtime file deletion or replacement. Keep each report's logical key,
generation, content type, metadata and SHA-256 mapping with those blobs. Restore
through the local generation provider; raw blobs must not be dropped into the
runtime folder or private `.qcas` metadata tree.

An incomplete result exits with status `2` and records unresolved issues. Review
the private report, fix missing permissions/files or unsupported references, then
resume that run; do not treat a database dump alone as proof that every referenced
file was copied. The cloud identity needs bucket-list permission for the
application's known-company prefixes and read access to their objects and current
mirror generations. The exporter does not expand inventory to unrelated shared-
bucket objects, arbitrary external URLs or retained noncurrent generations.

The export reads the current authoritative database and supported application
file references. It copies usable bytes through the local storage driver, checks
SHA-256 evidence, preserves existing keys/URLs and published file tombstones, and
reports missing or unsupported objects. The AWS runtime uses ordinary readable
files plus private key/generation metadata; a raw `aws s3 sync` into that folder
does not create valid local copies. S3 originals and source business
records remain unchanged. A completed database dump is a recovery copy, not a
local running replica or an automatic database failover.

The database dump is transactionally consistent, and each file is checked when it
is copied. Those two steps do not form one atomic database/files recovery point
while users keep writing. Pause all application and integration writers for the
final run when a matching recovery point is required; otherwise retain the run's
verification/report and reconcile changes made during the export. Test restoring
the archive and opening copied documents in an isolated environment before
relying on the bundle for disaster recovery. This command does not schedule future
database backups or change the existing AWS snapshot policy.

## Make readable files the live AWS store

The AWS profile now writes new file bytes directly to `/data/qcas/uploads-browser`
and mirrors them to S3. Termix/SFTP can open normal PDFs and images there without
running a separate exporter after every upload. The application keeps the logical
key, generation and metadata in the private `.qcas` directory. Do not edit, move,
rename or replace live files through SFTP; use the application so hashes and
metadata remain consistent. Files are private company data, not a public folder.

Before maintenance, build the updated backend image from this checkout. Keep the
existing root `.env`, S3 keys, authentication secret and stable storage-node ID.
These commands do not change the primary database or delete S3 objects:

```sh
export QCAS_BROWSE_GID="$(id -g ubuntu)"
sudo env QCAS_BROWSE_GID="$QCAS_BROWSE_GID" sh scripts/prepare-data-disk.sh --backups-only
# Build the updated backend before invoking the migration CLI.
docker build -t qaccounting-hybrid-backend -f apps/backend/Dockerfile .
# Optional bootstrap DB recovery copy; does not need either upload format.
sh scripts/save-current-data-local.sh --database-only --execute --run-id before-readable-20261113
# Read-only legacy inventory; creates no files.
sh scripts/migrate-readable-uploads.sh
```

Plan enough free space for the legacy store, the new verified store and any
existing browsing snapshot. Before executing, stop every application/integration
writer and scheduler, including old cloud-only backends, and stop the hybrid
`local-files` service. Discover the actual existing Compose project from container
labels; do not assume an unrelated host application has the same project name.
Do not run `down -v`. The explicit maintenance acknowledgement below is required;
the wrapper additionally refuses a running hybrid backend or a running container
bound to either storage root:

```sh
sudo env QCAS_BROWSE_GID="$QCAS_BROWSE_GID" sh scripts/migrate-readable-uploads.sh --execute --writers-stopped
sh scripts/prepare-data-disk.sh --readable-uploads --check
# Build/preload the matching web/OCR images as usual before --no-build.
sh scripts/setup-hybrid-files.sh --target aws --no-build
```

The migration reads `/data/qcas/uploads` without writing it, creates a fresh
service-owned `.readable-migration-<timestamp>-<pid>` staging sibling, and verifies
every recognized legacy file and its metadata before publishing the staged root.
An unknown, corrupt or unsafe source prevents completion. An existing
`uploads-browser` one-time snapshot is preserved as
`uploads-browser.snapshot-<timestamp>-<pid>`; its ownership and contents are not
changed. Failed migrations keep staging output for review and leave the existing
browser folder in place. Do not start the app after a failed migration. A missing
or invalid `.qcas/migration-complete.json` prevents AWS startup; making an empty
folder, changing owner or rerunning the old browsing exporter does not bypass it.

For a genuinely fresh installation, prepare the empty legacy source once with
`sudo sh scripts/prepare-data-disk.sh --cloud-copies`, then run the same explicit
migration. A verified zero-file migration creates the required readiness marker.
After cutover, startup checks use only the new root and do not require the old
folder. **The migration never deletes `/data/qcas/uploads`.** Keep it as a rollback
copy until a new upload appears in the readable tree, the application's download
opens with matching bytes, and Docker inspection confirms no live container binds
the old path. Only then may the engineer separately retire the legacy folder;
do not remove backups or preserved browser snapshots as part of this migration.

The root and raw directories belong to service UID 1001 and the Ubuntu primary
GID selected by `QCAS_BROWSE_GID` (default 1000), with mode `0750`. Raw files use
`0640`; `.qcas` is `0700` and its metadata files `0600`, readable only by the service. Keep
`QCAS_BROWSE_GID` exported for every direct Compose command so its value matches
preparation and migration. The Ubuntu group receives read/traverse access to raw
files, not write access or permission to private metadata. Restart the SSH/SFTP
session after changing group membership. Other local users receive no access.

Original filenames are kept when metadata provides them, with normal extensions
and a stable key/generation suffix under company/module folders. This separates
files whose original names match without changing their logical storage keys.

In Termix open the host **Files** tab and enter `/data/qcas/uploads-browser`, then
open a PDF/image or choose Download. The tree automatically reflects new files
accepted by the local mirror service. [Termix file manager documentation](https://docs.termix.site/plugins/file-manager/).
The old `export-uploads-for-browsing.py` remains an offline recovery-bundle viewer;
if needed, give it a different fresh output path such as
`/data/qcas/recovery-browser-<run-id>`. Never point it at the live store.

## Optional local database target

The cloud/readable-upload preparation modes do not create a PostgreSQL directory. If
selecting this optional target on AWS, prepare the full data-disk directory set
with `sudo sh scripts/prepare-data-disk.sh` and validate it with `--check` before
starting the target. Existing database directories must retain their reviewed
ownership and contents.

After source-version review, configure the separate private
`LOCAL_MIRROR_ADMIN_PASSWORD` and `LOCAL_MIRROR_APP_PASSWORD` settings. The app
password must have at least 32 URL-safe characters. The default PostgreSQL image
uses the version-16/17 data layout; choose a compatible version deliberately.
Then include the local target explicitly:

```sh
sh scripts/setup-hybrid-files.sh --target aws --database-mirror
sh scripts/setup-hybrid-files.sh --target laptop --database-mirror
```

This starts an empty private PostgreSQL target without changing the backend's
remote database URL or making the app depend on it. It does not install business
schema, create an administrator, seed records, copy data or enable replication.
The setup message reports this distinction. Follow [database-ha.md](database-ha.md)
for operator-controlled schema/copy, replication, witness and promotion work.

The laptop database-target Compose file order is:

```sh
docker compose -p qaccounting-hybrid-laptop --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml \
  -f docker-compose.database-mirror.yml -f docker-compose.hybrid.laptop.yml \
  -f docker-compose.database-mirror.laptop.yml ps
```

Keep the project and file order when running manual target commands, so the
Linux bind mounts are replaced by the laptop's named volumes.

## Database cutover status and next steps

The current existing database was inspected read-only on 2026-11-03. It runs
PostgreSQL 16.15 with `wal_level=replica`; logical replication is not enabled.
The current application connection uses a superuser role, which must be replaced
with a dedicated application role before safe write fencing is possible. No
server setting, live schema, role or data was changed by that inspection.

Both supplied hybrid profiles therefore continue to use the existing remote
writer. An empty local database container is not a working replicated database.
An operator must first arrange the shared PostgreSQL restart for logical WAL,
dedicated roles and private routing, schema copy, one independent replication
slot per target, and monitored initial data copy. These are described in
[database-ha.md](database-ha.md).

The implemented [planned switchover command](planned-database-switchover.md)
checks fencing, a replicated barrier, schema/data parity and sequences before
activating a prepared target. It does not implement unreachable-source automatic
failover, update application routing, or provide independent writable laptop
records that automatically merge later. Until the replication and writer routing
are configured, losing Internet access on the laptop interrupts database-backed
accounting and login even when local file copies are present. Local-only
deployment remains available separately through the on-premise profile.

## Enabling trusted client address

By default, sign-in rate limits and `security_events.ip_address` use the leftmost `X-Forwarded-For` value, which the caller controls (AUTH-2). To switch to the address your gateway actually saw:

1. In your gateway nginx, apply `docker/nginx/trusted-client-address.conf.example`. It overwrites `X-Forwarded-For` with `$remote_addr` instead of appending to it. Add the `set_real_ip_from` block only if another proxy sits in front of the gateway. `docker/nginx/default.conf` itself is not changed.
2. Backend: set `AUTH_CLIENT_ADDRESS_MODE=trusted` and `TRUSTED_PROXY_CIDRS` to the gateway and web container addresses (for example, the Compose network range).
3. Web: set `FORWARD_CLIENT_ADDRESS=true`. The web proxy and server-side calls then forward one address: the rightmost `X-Forwarded-For` entry, which the gateway set.
4. Restart, then fail one sign-in on purpose and check that `security_events` records your workstation's address, not a container address.

If the backend starts in `trusted` mode with `NODE_ENV=production` and an empty `TRUSTED_PROXY_CIDRS`, it logs a warning: every request would then share one sign-in limit. To switch back, unset the three keys and restore the nginx line; no code change or migration is involved.
