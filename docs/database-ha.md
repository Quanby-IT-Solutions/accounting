# Keep the existing cloud database and prepare a local mirror

The existing remote database remains the application's writer. The files in
`docker/ha/` provide a read-only readiness check, explicit operator templates for
logical replication, and optional witness infrastructure. They do not change
`DATABASE_URL`, create a database, enable replication, or enable automatic
database failover when the application starts.

The implemented [planned switchover command](planned-database-switchover.md)
verifies and promotes a prepared target while both endpoints are reachable and
all application writers are fenced. It does not enable outage failover.

Dual file storage is separate from database availability. A working local file
copy does not make accounting records writable when the only database writer is
unreachable. A missing cloud database connection must not be reported as a saved
accounting transaction.

## What must be verified first

Ask the database operator to confirm the exact existing application database,
PostgreSQL version, ownership and replication permissions. A connection URL alone
does not establish permission to change shared server settings. Do not replace
the current remote database or turn a shared PostgreSQL cluster into a physical
replica of another cluster.

1. Source `wal_level` must be `logical`, with enough replication slots and WAL
   senders. Changing these settings may need an operator-controlled server
   restart that affects other databases on the same server.
2. Use a dedicated replication role with the required table access, private/VPN
   routes, certificate-verified TLS and database-specific `pg_hba.conf` rules.
   Do not expose PostgreSQL or etcd to the public internet.
3. Inventory only the accounting database's application schema. Review all tables,
   primary keys/replica identity, extensions, column types, constraints, functions,
   triggers and RLS. Resolve tables without an update/delete replication identity
   explicitly; these templates never change table identity automatically.
4. The local target must have a compatible PostgreSQL version and matching schema.
   The repository's on-premise image uses PostgreSQL 16. A source newer than 16
   needs a target-version review; downgrades are not assumed to work.
5. Set WAL-retention limits and alerts before creating a source slot. A disconnected
   subscriber can retain WAL on the existing cloud server. Decide the lag/data-loss
   policy and how to rebuild a replica whose required WAL has been removed.

These requirements follow PostgreSQL's [logical replication security guidance](https://www.postgresql.org/docs/16/logical-replication-security.html)
and [replication restrictions](https://www.postgresql.org/docs/16/logical-replication-restrictions.html).

## Read-only readiness report

After rebuilding the backend image, the existing AWS deployment can produce this
report directly, using its current private `DATABASE_URL` and TLS settings:

```sh
docker compose run --rm --no-deps --entrypoint node backend \
  apps/backend/dist/modules/database-replication/readiness-command.js \
  --expected-database accounting_pos
```

Replace `accounting_pos` with the actual existing accounting database name. This
standalone command does not start the application, load S3, initialize a database,
or apply any schema. It requires an explicit `DATABASE_URL` in the container,
refuses another database, uses one bounded read-only transaction and prints
metadata JSON with fixed, credential-free errors. `inRecovery` reports whether
the inspected server is a standby. No host `psql` installation or new service
file is needed for this path.

For a separate operator workstation, the optional host-`psql` path is also
available:

Prepare a private libpq service and password file, using
`docker/ha/pg_service.conf.example` as a reference. Keep both outside version
control with owner-only permissions. The service should use `sslmode=verify-full`
and the provider's trusted CA; never paste a password into this command or chat.

With a compatible `psql` client installed, run on a machine allowed to reach the
existing database:

```sh
sh docker/ha/check-database.sh \
  --service qcas-cloud-audit \
  --database accounting_pos \
  --schema public \
  --service-file /private/path/to/pg_service.conf
```

Replace `accounting_pos` with the actual configured accounting database. The
expected-name check refuses a different database. The helper uses a read-only
transaction and timeout; it never queries application records or returns
passwords, connection URLs or subscription connection strings. Connection errors
are summarized without printing the service's private diagnostics.

The JSON report includes version, WAL settings, role capabilities, slot capacity,
extension versions, table identities, sequence count and a column fingerprint.
`automaticFailoverConfigured` is always false. The fingerprint checks column
shape only; it is not a substitute for reviewing complete schema/migrations or a
replication health check.

## Operator-controlled cloud-to-local replication

This initial direction preserves the existing cloud writer and creates a local
read-only mirror. Keep the local application stopped during target preparation.
Do not run the fresh administrator bootstrap or demo seeds on a mirror target.

An optional local PostgreSQL target is prepared in
`docker-compose.database-mirror.yml`, appended to the **base plus hybrid** files.
It adds only a private PostgreSQL service and leaves the backend's existing cloud
connection and dependencies unchanged. Set separate
`LOCAL_MIRROR_ADMIN_PASSWORD` and `LOCAL_MIRROR_APP_PASSWORD` values privately in
the existing root `.env` (generate each separately with `openssl rand -hex 32`).
Keep unrelated settings and existing tokens. Both hybrid targets use root `.env`
by default; a separate private profile requires explicit `--env-file PATH`. Select
`LOCAL_MIRROR_POSTGRES_IMAGE` after inspecting the source version. Its default is
`postgres:16-alpine`; the bind target uses the PostgreSQL 16/17 directory layout,
so other major versions also need an image/data-directory review.

After confirming that `/data/qcas/postgres` is a dedicated empty target and is not
used by another running PostgreSQL instance, an operator can prepare **only** the
target database service:

```sh
sh scripts/prepare-data-disk.sh --check
docker compose -p qaccounting-hybrid --env-file .env \
  -f docker-compose.yml -f docker-compose.hybrid.yml \
  -f docker-compose.database-mirror.yml \
  up -d --wait --no-build postgres
```

This initializes the local cluster, empty `qaccounting` database and its separate
owner role using the existing init script. It does not create application tables,
administrator accounts, replication slots or subscriptions. No schema bootstrap,
seed or restore runs at startup. Existing PostgreSQL directory contents and role
passwords are not reset by changing environment values.

The initially created `qaccounting` role is a schema/import owner, **not** an
enforced read-only reader. Keep application connections pointed at the cloud.
After schema preparation, an operator must create/grant an appropriate separate
read-only reader and review its permissions before allowing local reads. An
optional accidental-write guard for the owner is
`ALTER ROLE qaccounting SET default_transaction_read_only = on`; that setting is
overridable and is **not fencing or a security boundary**. Writable promotion
requires the separate gates below.

1. Back up and rehearse the existing database. Copy its reviewed schema to the
   empty local target with ownership/privileges mapped deliberately. Keep
   application tables empty; logical initial copy will populate them.
2. On the **existing cloud application database**, review
   `docker/ha/publisher.sql.example`. It requires explicit `apply=true`, an expected
   database and application schema. It creates an isolated publication for the
   current tables of that schema; it does not publish every database, modify
   existing publications or alter application tables. Partitioned parents include
   their partitions. Review cross-schema partitions/foreign-key dependencies.
3. On the **local target**, review `docker/ha/subscriber.sql.example`. It checks
   that the schema exists and its application tables are empty. Supply the private
   connection string through `QCAS_SOURCE_REPLICATION_CONNINFO`, with `passfile`
   and `sslrootcert` paths readable by the PostgreSQL server process. The template
   creates a **disabled** subscription and deliberately creates no source slot.
   Supply an explicit `slot_name` and target-specific `subscription_name`; every
   AWS/laptop subscriber requires its own independent source slot. The
   `publication_name` may be shared by both targets. The
   [switchover guide](planned-database-switchover.md#separate-aws-and-laptop-mirrors)
   provides example names.
4. After retention/capacity review, an operator creates the matching `pgoutput`
   slot on the source and promptly enables the local subscription, following the
   commented commands in that template. Do not leave an unused slot accumulating
   WAL. Monitor table-copy readiness, apply errors, lag, slots and disk usage.
5. Verify row counts and the application/invoice/PDF manifests without routing
   writes to the subscriber. New tables and schema migrations require explicit
   publication membership and schema management on both sides.

The templates intentionally fail if their publication/subscription already exists;
they do not overwrite an existing replication setup. Evaluate changes with the
database operator rather than rerunning a creation template blindly. `CREATE
SUBSCRIPTION` and publisher-side slot operations have separate privilege and
transaction restrictions; see the [PostgreSQL command reference](https://www.postgresql.org/docs/16/sql-createsubscription.html).

## Requirements before writable failover

PostgreSQL logical replication does **not** replicate sequence state or DDL.
Current invoice allocation uses database-local row locks/counters, and canonical
journal posting uses advisory locks. Sending the same transaction independently
to both databases is unsafe. The application must continue using one writer.

A safe promotion procedure must:

- Obtain a quorum-protected writer lease/epoch and verify the candidate's apply
  position. Define what happens to committed changes that have not reached it.
- Fence **every** writer to the old database, including background jobs and
  integration clients, and terminate old sessions through an operator-approved
  mechanism. A failed ping or a changed application URL is not fencing.
- Reconcile schema, sequences, constraints and invoice counters before allowing
  writes to the promoted target. Preserve identities and transaction idempotency.
- Treat a lost COMMIT acknowledgement as an uncertain outcome. Check the original
  business transaction before retrying; never silently rerun arbitrary SQL against
  the other database.
- Reconcile/reseed and reverse replication before the recovered former writer
  accepts writes again. Do not turn on bidirectional publication blindly.

`docker/ha/write-gateway.disabled.cfg` records these gates and intentionally has
no listener or backend. A witness cannot fence an existing shared remote server
without the necessary database/operator control. PostgreSQL documents the need
for [fencing during failover](https://www.postgresql.org/docs/16/warm-standby-failover.html).

Using local as the preferred writer later can retain the **same** existing cloud
database as its subscriber, but that is a separate reviewed switchover: it needs
permission for cloud-side subscriptions, a private reachable route from the cloud
database to the LAN publisher, identity/sequence reconciliation, and fencing.
It is not enabled by this initial cloud-to-local mirror configuration.

## Optional three-host witness template

`docker-compose.ha-witness.yml` is a standalone etcd template, not an application
overlay and not a database failover controller. It uses the pinned official
`gcr.io/etcd-development/etcd:v3.7.3` image verified from the
[etcd release instructions](https://github.com/etcd-io/etcd/releases/tag/v3.7.3).
It requires existing host directories and mutual TLS for clients and peers,
following [etcd transport security](https://etcd.io/docs/v3.7/op-guide/security/).

Copy `.env.ha.example` privately to `.env.ha` on **three independent hosts**.
Set a unique member name/IP/DNS on each, matching the fixed member names `local`,
`cloud`, `witness`; share the same cluster token and initial membership. Provision
private DNS/VPN/firewall routes and CA-signed certificates first. The peer
certificate needs server and client authentication usage plus that member's DNS
SAN. `client.crt` is the member's client-facing server certificate and must also
support client authentication for the documented shared certificate layout.

The file uses Linux host networking and binds only the selected private IP.
Permit ports 2379/2380 only from approved infrastructure peers/clients. Do not
publish them through the web domain. Prepare protected etcd directories and keep
TLS private keys readable only by their service operator/container user.

An example placement is the local database host, a separate witness on the same
LAN, and a cloud host. Local plus LAN witness can retain two of three members
during an internet outage; a single local host failure can leave witness plus
cloud. If the **whole local site** fails, that arrangement leaves cloud without
quorum. A third-site witness has a different network-partition tradeoff. Placement
must be chosen for the actual failure model; do not place multiple voting members
on the same host to simulate fault tolerance.

An operator can validate configuration without starting anything:

```sh
docker compose --env-file .env.ha -p qcas-ha-witness \
  -f docker-compose.ha-witness.yml config --quiet
```

Bootstrap a new witness cluster only after reviewing data directories and all
three members together. Do not reuse `initial-cluster-state=new` to recreate a
lost existing cluster; use etcd's documented member/recovery procedures. No
witness was provisioned or tested against live infrastructure by adding these
templates.

Database failover will have a finite detection/promotion pause even after the
required control plane exists. Existing in-flight transactions can still have
uncertain results. These preparation files do not promise error-free database
writes merely because either storage location remains reachable.

## Configuration validation

The isolated wrapper/configuration tests run without any database access:

```sh
node --test docker/ha/test/preflight.test.mjs
```

An opt-in smoke harness starts a new temporary native PostgreSQL cluster using
Unix sockets only, tests the preflight with a limited audit role, exercises the
templates' safety gates and an explicit logical-copy fixture, then removes the
cluster. It never connects to the configured application database:

```sh
python3 docker/ha/test/run-native-smoke.py --pg-bin /path/to/postgresql/bin
# Also exercise the compiled backend command with isolated test pools:
# append --readiness-command apps/backend/dist/modules/database-replication/readiness-command.js
```

The native smoke was verified with PostgreSQL 17. It does not verify the actual
remote provider's permissions, source/target compatibility, witness networking,
certificate provisioning, replication lag under load, or writable failover.
