# Use the dedicated `/data` disk

The optional `docker-compose.data-disk.yml` overlay puts application data on the
Ubuntu server's mounted data disk. It must follow both the base Compose file and
the on-premise overlay. It is not enabled by ordinary cloud Compose commands.

| Host path               | Container path             | Contents                   |
| ----------------------- | -------------------------- | -------------------------- |
| `/data/qcas/postgres`   | `/var/lib/postgresql/data` | Local PostgreSQL database  |
| `/data/qcas/uploads`    | `/data/files`              | Private local file objects |
| `/data/qcas/ocr-models` | `/models`                  | OCR model cache            |

The backend uses `DEPLOYMENT_MODE=onpremise` and
`LOCAL_STORAGE_PATH=/data/files`. The database service remains `postgres`, with
application database/role `qaccounting`, matching the local database safeguards.
Keep the existing HTTPS proxy and ports 3001/3000; the public app origin remains
`https://qaccounting.quanbyit.com`.

This does not relocate Docker images, container logs or build cache. They continue
using Docker's current data root. It does not copy data from the existing remote
database, bucket or named volumes. Changing mounts alone can expose an empty
installation; it is not a migration.

For hybrid local/S3 files with the existing remote database, use the separate
[hybrid profiles](hybrid-targets.md) and this machine's existing root `.env`.
Those profiles have their own mount layout and must not be combined with the
on-premise/data-disk overlays described here.

## Keep the remote database and save cloud files locally

For an AWS VM that keeps its current remote database and S3 bucket, use the AWS
hybrid profile, not the on-premise/data-disk overlay. For an initial bootstrap, prepare its private backup folder:

```sh
findmnt --mountpoint /data
sudo sh scripts/prepare-data-disk.sh --backups-only
sh scripts/prepare-data-disk.sh --backups-only --check
```

The AWS live file store is `/data/qcas/uploads-browser`, mounted at `/data/files`
in the private local-files service. New uploads are ordinary readable files and
are also mirrored to S3. The root belongs to `1001:${QCAS_BROWSE_GID:-1000}` with
mode `0750`; file bytes use `0640`, allowing the Ubuntu SFTP group to read without
allowing other users or making documents publicly accessible. Private `.qcas`
metadata stays service-only. The backend recovery folder `/data/qcas/backups`
remains `1001:1001`, mode `0700`.

For an existing server, follow the explicit [readable storage migration](hybrid-targets.md#make-readable-files-the-live-aws-store)
before startup. It verifies every legacy file, preserves any previous one-time
browsing export, and publishes the new store only after verification. Creating an
empty folder is insufficient: AWS startup requires the migration completion marker.
After migration, validate with `sh scripts/prepare-data-disk.sh --readable-uploads --check`.
That mode never requires the old `/data/qcas/uploads` folder. It refuses to change
existing ownership, permissions or contents automatically. A separate mounted data
filesystem is required; an empty `/data` directory on the boot filesystem is refused.

`docker-compose.hybrid.aws.yml`, appended after the base and hybrid files, maps
the readable file store into the local service and backups to `/data/backups` in
the backend. The AWS setup wrapper checks the actual disk before any Docker
command, verifies the migration marker, and requires local service readiness.
New uploads require a verified local copy; cloud repair can continue if S3 is
temporarily unavailable. No application or authentication database URL changes.

Before production automatic restarts, verify the actual mounted volume UUID in
`/etc/fstab` and install the reviewed Docker mount-ordering drop-in shown below.
A deployment-time disk check does not run when Docker automatically restarts a
container; do not rely on a local write acknowledgement alone as proof of the
intended host disk. The engineer must reconcile the actual mount and existing
Docker service configuration. The dependency affects every Docker workload on
the VM.

Follow [AWS hybrid setup and current-data export](hybrid-targets.md). The explicit
`save-current-data-local.sh` command saves a database recovery archive under
`/data/qcas/backups/<run-id>` and backfills supported existing files through the
application storage driver. It does not delete source records or S3 objects.

## Prepare the host directories during the planned deployment

From `/home/ubuntu/accounting`, after the 100 GB disk is already mounted at `/data`:

```sh
findmnt --mountpoint /data
sudo sh scripts/prepare-data-disk.sh
sh scripts/prepare-data-disk.sh --check
```

The helper refuses an absent disk or the boot filesystem, rejects symlinks,
creates missing directories with the container users' permissions, and validates
existing directories without changing their ownership or contents. It never
formats, mounts, copies data, starts containers or changes a database. Backend
uploads use UID/GID 1001; OCR models use 10001. PostgreSQL's entrypoint assigns its
own database directory ownership when it initializes the cluster.

The overlay disables Compose's automatic creation of missing bind directories,
so a missing prepared path causes an error instead of creating a root-owned
folder. See [Compose bind options](https://docs.docker.com/reference/compose-file/services/#long-syntax-5).
The setup wrapper also checks that the real data disk is mounted before building
or starting anything when `--data-disk` is used.

Configure `/data` as a persistent mount using the actual disk UUID. Container
automatic restarts also need mount ordering; they do not invoke the setup wrapper.
A Docker systemd drop-in is prepared at
`docker/systemd/qcas-data-disk.conf.example`. It is required for the documented
AWS automatic-restart safeguards; review its host-wide effect during the planned
deployment:

```sh
sudo install -D -m 0644 docker/systemd/qcas-data-disk.conf.example /etc/systemd/system/docker.service.d/qcas-data-disk.conf
sudo systemctl daemon-reload
```

The drop-in makes Docker wait for `/data` and refuses daemon startup when it is
not a mount point, using [systemd mount dependencies and conditions](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html#RequiresMountsFor=).
It affects **all Docker workloads on the host**. Review the persistent mount and
schedule any Docker restart during the maintenance window; installing this file
does not require restarting the running daemon immediately.

## Configuration for the public domain

Use the settings in `.env.onprem.example` in a private `.env.onprem`, with these
public-origin values:

```dotenv
APP_URL=https://qaccounting.quanbyit.com
GATEWAY_BIND=127.0.0.1
GATEWAY_PORT=3001
```

`127.0.0.1` here is the local nginx upstream binding; users still open the HTTPS
domain. Supply the remaining database/authentication/OCR secrets privately.
For an existing-data migration, retain the **existing `BETTER_AUTH_SECRET`**:
changing it can make stored two-factor secrets unreadable. Use new separate local
database administrator/application passwords; these do not replace user account
passwords in the restored application tables.

Every data-disk Compose command must include all three files, in this order:

```sh
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml -f docker-compose.data-disk.yml config --quiet
```

For a **fresh installation only**, after directories and settings are prepared:

```sh
sh scripts/setup-onprem.sh --data-disk
# With images and the /data/qcas/ocr-models cache already provisioned offline:
# sh scripts/setup-onprem.sh --data-disk --no-build
```

For manual start/stop/logs/backup/model-import commands from the on-premise guide,
add `-f docker-compose.data-disk.yml` after `-f docker-compose.onprem.yml`. Keep the
same project name. Omitting it selects the old named volumes instead of this disk.

## Existing-data cutover must be separate

Do not run the fresh-install setup script before restoring an existing database.
A planned migration must:

1. Inventory the source PostgreSQL version, extensions, schema, file keys and
   existing external file URLs. Back up the source and verify the restore process.
2. Initialize only the local PostgreSQL cluster/role, leaving the application
   database empty. Restore the source database with ownership/privileges reviewed
   for the local `qaccounting` role. Preserve user IDs, password hashes, password
   history and invoice/file references. Do not run seeds or an automatic schema
   push; review any missing migrations separately.
3. Import bucket objects through the application's local storage driver using
   their original keys. **A raw S3 sync into `/data/qcas/uploads` will not work**:
   local objects contain metadata and bytes in hashed `.qafile` envelopes. Report
   unsupported keys/content/sizes explicitly, and verify byte hashes against the
   source, including saved invoice PDF hashes.
4. Pause every writer for the final database dump and file delta. Verify row
   counts, login, uploads/downloads, invoice PDFs, OCR and realtime before pointing
   production at the new installation. Keep the source available for rollback
   until the cutover is accepted.

No live migration, database restore, bucket import or server configuration is
performed by adding these files to the repository.

## Snapshot coverage and location

Confirm that the actual data volume is selected by the daily snapshot policy and
that a restore has been tested. A live EBS snapshot does not include unwritten
application/OS buffers; use a database-aware backup or pause writes for a
consistent database/files recovery point, as described in
[AWS snapshot guidance](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-creating-snapshot.html).

The path `/data` does not establish geographic residence. Verify the server and
volume location, snapshot destinations/copies, remaining remote database/bucket
copies, backups and external services before making a Manila data-location claim.
Neither snapshot policy nor physical placement is verified by this configuration.
