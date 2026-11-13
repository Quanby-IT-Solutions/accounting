# Hybrid files and database replication

Hybrid file mode attempts both local storage and S3 for each new write. It succeeds
after at least one destination actually stores the bytes, records the missing copy
in a durable PostgreSQL queue, and retries with bounded requests and backoff.
If neither destination succeeds, the request fails. A healthy authoritative
database is required for authorization, the manifest and the queue.

The AWS profile additionally requires a verified local copy before accepting a new
file write (`STORAGE_MIRROR_REQUIRE_LOCAL_COPY=true`). If the local disk or file
service is unavailable, the upload fails and the previously published file stays
visible; S3 success alone is insufficient. Once a local copy is stored, a failed S3
copy remains queued for repair. The default portable mirror policy still accepts
either provider, including the laptop profile.

The existing remote database is retained. The database part is **not automatic
write failover yet**: [database replication and witness preparation](database-ha.md)
provides a read-only readiness check, explicit logical-replication examples and
three-host witness configuration. The implemented
[planned switchover command](planned-database-switchover.md) verifies a prepared
target before an operator routes writes to it. An operator must enable compatible replication,
synchronize schema/sequences, configure write fencing and rehearse promotion
before the app can keep writing through a primary database outage. Two database
URLs and a witness alone do not provide that guarantee.

## File behavior

| Event                                 | Behavior                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Local file write fails, S3 succeeds   | Default mirror: save succeeds and retries locally. AWS required-local policy: save fails           |
| S3 write fails, local succeeds        | Save succeeds; cloud copy is retried                                                               |
| Both writes fail                      | Save fails; the previously committed version stays visible                                         |
| One saved copy is missing or corrupt  | Read the other copy, verify its hash and queue repair                                              |
| Application restarts                  | Pending repairs remain in the authoritative database                                               |
| Authoritative database is unavailable | Requests cannot safely authorize or publish files; database failover must be configured separately |

Existing cloud-only and local-only deployments retain their behavior. The
independent `FILE_STORAGE_MODE` setting accepts `cloud`, `local` or `mirror`.
`DEPLOYMENT_MODE` still controls local authentication/mail behavior.

Mirror mode keeps stable logical keys in business records, while storing immutable
physical generations under `_qcas/mirror/v1/<generation>` in S3 and
`/data/qcas/uploads/.mirror/<generation>/` locally in the portable envelope format.
The AWS readable profile instead stores normal file bytes under
`/data/qcas/uploads-browser`, with generation/key mappings in private `.qcas`
metadata. It is the live store and updates automatically for new uploads. A generation is published only
after one copy is acknowledged. Downloads use authenticated application endpoints,
verify the stored SHA-256 and fall back between providers. Cloud signed URLs are
not used for mirrored downloads. API-key QLegal clients must keep sending their
key when fetching the protected invoice PDF URL.
Keep the S3 mirror prefix private to the application identity; random generation
names are not an access-control boundary.

Deletes first publish a durable logical tombstone, then retry cleanup of the current physical generation. Physical cleanup can remain pending even when logical deletion succeeds.
Delayed jobs cannot publish an older version or resurrect a deleted logical file.
Overwritten historical generations and abandoned partial writes are retained;
there is no automatic historical-object garbage collector in this change. Treat
physical retention/purge as an explicit storage policy.

Unmanifested existing keys can still be read from the old local/S3 location. They
do not appear in manifest-based listings or gain a second copy automatically.
Use the explicit [current-data export](hybrid-targets.md#save-existing-data-on-the-aws-disk)
to inventory and backfill referenced files. It retains existing logical keys and
URLs, reports unsupported/missing references, and does not copy unrelated objects
from a shared bucket.

## Prepare a deployment without changing the live database connection

Merge the settings in `.env.hybrid.aws.example` into the existing root `.env`,
preferably with the private helper in [hybrid-targets.md](hybrid-targets.md).
Keep unrelated root settings and existing private tokens. Set the existing remote
application connection in `HYBRID_DATABASE_URL` and its direct/session connection
in `HYBRID_REALTIME_DATABASE_URL`. Preserve the existing `BETTER_AUTH_SECRET` and
S3 configuration in `apps/backend/.env`. Use a trusted database CA, or explicitly
retain the previously reviewed PostgreSQL TLS compatibility setting where needed.
The root `APP_URL` remains `https://qaccounting.quanbyit.com`; existing nginx
upstreams 3001 and 3000 remain valid.

Generate a new private `LOCAL_STORAGE_TOKEN` of at least 32 characters, and retain
the existing private OCR token. The backend and private local file service receive
the same local-storage token. The file service publishes no host port.

Prepare the already mounted `/data` disk and complete the explicit
[readable storage migration](hybrid-targets.md#make-readable-files-the-live-aws-store).
Use `--backups-only` for a database backup before migration; after migration use
`sh scripts/prepare-data-disk.sh --readable-uploads --check`, as explained in the
[data-disk guide](data-disk.md). The AWS-only overlay also mounts
`/data/qcas/backups` into the backend at `/data/backups`. It does not start or
switch to a local database. Upload file I/O remains isolated in the separate
local-file service; the API's only data-disk bind is its private recovery-bundle
folder. Docker has no API health dependency on the file service, but the AWS setup
wrapper requires the disk before starting services and checks local-file readiness
before reporting success. If the file service later fails while the API remains
online, the required-local policy blocks new uploads until it recovers. A missing
API host, Docker daemon, network or authoritative database still requires its own
availability setup.

Local file I/O has bounded request concurrency and a separate container memory
limit (default 512 MiB, adjustable with `LOCAL_FILE_MEMORY_LIMIT`). If a missing
bind path prevents that container starting, restore the mounted disk, rerun the
readable-upload disk check, and run the same AWS Compose command with
`up -d --no-deps --wait --wait-timeout 60 local-files`. Uploads can resume after
the local service is healthy; pending cloud copies continue retrying. The setup never creates a replacement
directory on the boot disk or mounts/formats a device automatically.

Before relying on production automatic restarts, the engineer must verify the
actual data-volume UUID and its persistent `/data` mount in `/etc/fstab`, and
configure Docker to wait for that mount. The checked-in systemd drop-in provides
`RequiresMountsFor=/data` and `ConditionPathIsMountPoint=/data`:

```sh
sudo install -D -m 0644 docker/systemd/qcas-data-disk.conf.example /etc/systemd/system/docker.service.d/qcas-data-disk.conf
sudo systemctl daemon-reload
```

These commands install/reload the reviewed dependency; they do not immediately
restart Docker. Review them with the engineer because the drop-in gates **all
Docker workloads on this host**, including other applications. Reconcile the real
volume UUID, existing mount configuration and any current Docker drop-ins before
the next planned restart or reboot. The setup wrapper verifies the live disk now;
Docker restart policies do not run that wrapper. A local-copy acknowledgement
alone cannot prove the intended host disk is mounted, and direct base-only Docker
commands bypass this deployment check. No script formats/mounts a disk or changes
host systemd configuration automatically.

Use the same project and files for every hybrid command:

```sh
docker compose -p qaccounting-hybrid --env-file .env -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml config --quiet
```

Do not combine this overlay with `docker-compose.onprem.yml` or
`docker-compose.data-disk.yml`; they select a different database and mount layout.
Build the images before the maintenance window:

```sh
docker compose -p qaccounting-hybrid --env-file .env -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml build backend
docker compose -p qaccounting-hybrid --env-file .env -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml build web
docker compose -p qaccounting-hybrid --env-file .env -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml build ocr-worker
```

Before installing or upgrading the manifest schema, create a database-only
recovery copy with the newly built backend image. This mode does not need a file
manifest schema or a running local file service:

```sh
sh scripts/save-current-data-local.sh --database-only
sh scripts/save-current-data-local.sh --database-only --execute --run-id before-mirror-20261112
```

The first command inspects the plan; the explicit second command writes the
checked database archive under `/data/qcas/backups/before-mirror-20261112`. Use a
new run ID for a different backup; do not overwrite an earlier recovery bundle.
After the backup and schema review, apply only the new additive file
manifest/queue schema explicitly. This does not run application seeds, schema push
or unrelated migrations. Stop all version-1 mirror backends and their repair
workers before the version-2 upgrade; this is a maintenance operation, not a
rolling mixed-version upgrade. Use the already-built backend image:

```sh
docker compose -p qaccounting-hybrid --env-file .env -f docker-compose.yml -f docker-compose.hybrid.yml -f docker-compose.hybrid.aws.yml run --rm --no-deps --pull never -T --entrypoint node backend apps/backend/dist/modules/storage-mirror/schema-command.js --apply
```

Omitting `--apply` inspects the catalog without changes and fails if the expected
schema is missing or incompatible. Application startup does not apply this schema.
The initial migration lives at `packages/db/src/migrations/20261103010000_storage_mirror.sql`;
the version-2 upgrade is `packages/db/src/migrations/20261103020000_storage_mirror_nodes.sql`.
The explicit command installs both on a new manifest, or upgrades a compatible
version-1 schema while preserving file history. Version 2 requires a distinct,
stable `STORAGE_MIRROR_NODE_ID` for every independent local disk. It tracks local
copies and retry schedules per node, and verifies that nodes share the same S3
destination before treating a cloud copy as shared. See the
[AWS and laptop profiles](hybrid-targets.md) for the portable startup commands.

The updated invoice and payment flows also require the additive
[transaction-document archive schema](transaction-documents.md). Apply that
reviewed migration explicitly once on the shared writer before startup. The
hybrid wrapper inspects it read-only after the mirror schema check and stops
before replacing application services if either schema is missing or incompatible.
It does not apply transaction-document migrations automatically.

During the approved maintenance window, stop the old application backend and its
background schedulers as well as the old web/gateway before starting the hybrid
project; both projects otherwise compete for the same ports and can run business
jobs concurrently. Keep the old configuration and data for rollback. Then run:

```sh
sh scripts/setup-hybrid-files.sh --no-build
```

The script first validates the readable-store migration marker with the newly
built image, then verifies preloaded API images, the manifest schema and
transaction-document schema, and starts the
API independently. The AWS rollout then waits for the required local file
service to become healthy, failing the setup command if it does not. The API may
remain online, but uploads remain blocked until local storage recovers. OCR is
started separately and remains optional. This script does not configure database
replication, promote a database, migrate existing data, or alter host mounts.

For a connected fresh rollout, omitting `--no-build` builds images and prepares
OCR models; it still requires the explicit manifest-schema step first. An offline
rollout needs images and OCR models provisioned beforehand.

## Verification and operations

Rehearse with synthetic files: save with both providers available, deny access to
one provider at a time, and confirm the configured policy. With the AWS profile,
a local failure must reject a new upload; with S3 unavailable, a durable local
write can succeed and queue its cloud copy. Confirm fallback downloads, restore
the provider and confirm both copies contain the same bytes. Repeat after an API
restart to verify durable retries. Test both providers unavailable: the save must
fail clearly, preserving any prior committed file. Test deletes and QLegal PDFs.
Do not simulate outages against live business data without a maintenance plan.

Monitor per-node pending-copy state in `storage_mirror_nodes` joined to
`storage_mirror_generations` and `storage_mirror_current`, and backend repair
logs, to detect a degraded mirror. A successful save can temporarily have one copy;
this is asynchronous recovery, not a promise that both copies already exist.
If the only good copy is permanently lost before repair, the other side cannot
recover bytes it never received.

Database outage testing is a separate acceptance step after the operator completes
replication and controlled failover. See [database-ha.md](database-ha.md). Until
then, a failure of the existing remote primary still interrupts database writes.
