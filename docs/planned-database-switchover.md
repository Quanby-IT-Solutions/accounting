# Planned database switchover

The backend includes an operator command to promote a prepared logical PostgreSQL mirror during an agreed maintenance window. Inspection is the default. Promotion requires both databases to be reachable, a verified replication barrier, matching schema and data, and all writers to be paused. It does not implement automatic failover during an internet outage, change application database URLs, or reconnect an old primary as a subscriber.

The existing cloud database remains authoritative until an operator completes this procedure. PostgreSQL logical replication copies rows and their UUIDs; it does not copy DDL or sequence counters. The command verifies the application schema and advances owned sequence counters before enabling the target application role.

## Separate AWS and laptop mirrors

One publication can feed both targets. Every subscriber must use its own source replication slot; two subscribers cannot share a slot. The operator templates accept `publication_name` and `subscription_name`. The subscriber requires an explicit `slot_name` whenever `apply=true` and does not create that source slot or enable replication automatically.

| Target        | Example source slot       | Example target subscription |
| ------------- | ------------------------- | --------------------------- |
| AWS mirror    | `qcas_cloud_to_aws_v1`    | `qcas_aws_from_cloud_v1`    |
| Laptop mirror | `qcas_cloud_to_laptop_v1` | `qcas_laptop_from_cloud_v1` |

For example, supply `-v publication_name=qcas_cloud_to_local_v1 -v subscription_name=qcas_aws_from_cloud_v1 -v slot_name=qcas_cloud_to_aws_v1` to `docker/ha/subscriber.sql.example`, alongside its expected database, schema and apply settings. Provision that exact slot on the source, then enable that target's exact subscription. Pass the matching `--subscription` and `--publication` to the switchover command. Offline laptops can retain WAL on the source through their slots; the server operator must bound WAL retention and monitor/resynchronize inactive mirrors before source disk space is exhausted.

## Existing deployment prerequisite

Read-only inspection of the current cloud database on 2026-11-03 found PostgreSQL 16.15, `wal_level=replica`, and a superuser application connection. Logical replication requires `wal_level=logical`; changing it requires approval from that server's operator and a PostgreSQL restart. Other databases share this server. No server setting, role or live data was changed during preparation.

Before using this command, replace superuser application credentials with dedicated application roles. Provisioning, migrations and replication use separate operator/replication credentials. A superuser cannot be safely fenced by a normal application guard.

Provision a source role such as `qcas_cloud_app` with a private password, only the application's required table/sequence permissions, and no elevated privileges or memberships. Change every application/realtime/integration connection away from `postgres` before the maintenance window; fencing an unused new role does not stop an old superuser connection. The provided local PostgreSQL initializer already creates the ordinary `qaccounting` role and database. Ensure its restored schema permissions are correct. This command never creates roles, grants permissions, terminates sessions or changes credentials.

During the agreed maintenance window, the operator stops writers, changes the source role to `NOLOGIN`, changes the target `qaccounting` role to `NOLOGIN`, and sets `ALTER ROLE qaccounting IN DATABASE qaccounting SET default_transaction_read_only=on` on that target. `NOLOGIN` does not disconnect existing sessions: close them explicitly and verify all other writers are fenced before running inspection. These are operator actions on the intended databases, not startup settings to apply to a running cloud service.

## Preconditions

- Both endpoints run the same PostgreSQL major version, 16 or newer. Source WAL is logical.
- The mirror was initialized using the matching application schema and the existing publication/subscription setup in `docker/ha`. Its initial table copies are ready. This command does not overwrite a nonempty target, create a subscription, or create a replication slot.
- Source and target use different dedicated application role names. Each is an ordinary role without superuser, replication, create-role, create-database, bypass-RLS, or any role memberships, including grants of that role to other roles.
- Before inspection or promotion, both application roles are `NOLOGIN`, all existing application connections have been closed, and the target role has `default_transaction_read_only=on` for its target database. The operator connections are separate from these roles.
- Stop applications, scheduled jobs, integrations, migrations and other writers on **both** sides. Check for role switching and privileged/background writers. The command rejects other client sessions in either database, but cannot prove that every privileged or external writer is fenced. `ALL_WRITERS_PAUSED` is the operator's attestation of that boundary.
- The source has no enabled inbound subscription. The target has exactly one enabled subscription to the selected publication. The publication contains all ordinary application tables and the control table, without row or column filters.
- This first version rejects partitioned tables, physical standbys, unowned sequences, descending sequences and cycling sequences. Review those deployments separately. Verify application-specific DDL, permissions and extensions during provisioning; the catalog comparison is not a replacement for that review.

Do not enable writers on both sides. Setting the target role's default transaction mode to read-only is an additional guard; a normal PostgreSQL role can override that session setting, so `NOLOGIN` and closed sessions remain required.

## Install the replication barrier once

Review `apps/backend/src/modules/database-replication/failover-schema.sql`. Apply it explicitly on **each** intended database with an operator connection and `psql -X`, supplying `-v apply=true -v expected_database=THE_DATABASE`. It creates only the isolated `qcas_failover.barriers` control table and validates its shape and primary key. Without `apply=true`, it makes no changes. Keep operator connection details in a private libpq service or environment file.

On the source, add the control table to the already reviewed publication:

```sql
ALTER PUBLICATION qcas_cloud_to_local_v1 ADD TABLE qcas_failover.barriers;
```

The replication user needs `USAGE` on `qcas_failover` and `SELECT` on its `barriers` table. On the target, refresh the existing subscription's publication and wait for the control table's initial copy to finish. Do not blindly repeat `ADD TABLE` if the table is already published.

## Inspect

Build the backend with `pnpm --filter @repo/backend build`. Supply two private settings:

```dotenv
FAILOVER_SOURCE_OPERATOR_URL=postgresql://OPERATOR:ENCODED_PASSWORD@SOURCE_HOST:5432/accounting_pos
FAILOVER_TARGET_OPERATOR_URL=postgresql://OPERATOR:ENCODED_PASSWORD@TARGET_HOST:5432/qaccounting
FAILOVER_SOURCE_DB_SSL_MODE=verify-full
FAILOVER_SOURCE_DB_SSL_CA_FILE=/private/source-ca.pem
FAILOVER_TARGET_DB_SSL_MODE=verify-full
FAILOVER_TARGET_DB_SSL_CA_FILE=/private/target-ca.pem
```

These settings are for this standalone command, not the application's normal environment. It does not read `.env` files automatically or fall back to `DATABASE_URL`. Do not put operator credentials in a browser/public variable. It uses the same TLS resolver and restricted local-container plaintext opt-in as the existing database client. Omit a CA-file setting when the server certificate is already trusted; do not invent a CA path.

Run from the repository root:

```sh
node apps/backend/dist/modules/database-replication/failover-command.js \
  --source-database accounting_pos \
  --target-database qaccounting \
  --source-app-role qcas_cloud_app \
  --target-app-role qaccounting
```

This performs catalog inspection using read-only transactions and SELECT statements. It does not create a barrier, acquire advisory locks, stop replication, or change roles, data or sequence counters. It returns safe diagnostic codes without connection strings. A ready result confirms the checked prerequisites; it does not establish the external all-writers fence.

## Promote during the maintenance window

Only after the all-writers fence is in place and inspection is ready, repeat the command with:

```sh
  --apply --fence-confirmation ALL_WRITERS_PAUSED
```

Optional flags select `--schema`, `--publication`, `--subscription`, and a barrier/worker-stop `--timeout-ms` between 100 and 300000 milliseconds. The default is 60000. Do not use this command when the source is unreachable.

The apply sequence is:

1. Acquire cooperative operator locks and repeat the preflight.
2. Commit a unique source control-row barrier and wait for that exact row on the target. Recheck the fences and schema.
3. Disable the target subscription and wait for its apply workers to stop.
4. Lock the target application tables, compare all row counts and sorted SHA-256 row fingerprints, and reconcile ascending owned sequence counters. Existing source/target sequence state and the target's maximum stored identifiers are all considered, using integer-safe arithmetic. UUID values are left intact.
5. Recheck role/client fences. In one target transaction, remove the target role's default read-only guard and enable its login. The source role remains `NOLOGIN`.
6. Return `target-ready-for-manual-routing`. The operator now updates the application's database connection to the dedicated **target application role**, starts the target application, and checks it before restoring traffic. The command never writes an environment file or routes a request.

Full data comparison scans the tables and sorts row hashes. It has bounded SQL timeouts and can stop safely on a large or busy database; schedule enough maintenance time and size the test accordingly. Table contents are not returned by the command.

## Interrupted runs and returning to the cloud

On failure, review the returned state before taking any further action. The tool does not automatically retry or re-enable anything. The target remains fenced unless activation committed; the subscription may already be disabled.

PostgreSQL `setval` changes are **not rolled back**. An interrupted run can leave target counters advanced, producing harmless gaps. The tool never lowers them. If `activationOutcomeUncertain=true`, the activation COMMIT acknowledgement was lost: inspect the target role and database directly before deciding which side can write. Never assume that a connection error means the transaction failed.

Once the promoted local database accepts writes, the old cloud database is stale. Keep its writers fenced. Returning to cloud requires preparing and validating a new replication direction or a separate approved reconciliation/reseed, followed by another planned cutover. Do not simply enable the old cloud app or the old inbound subscription; that can lose local changes or create conflicts. This command does not implement automatic failback or concurrent local/cloud writes.

## Isolated verification

The focused Jest tests cover read-only inspection, role/client fencing, publication/schema guards, barrier timeout, same-count divergent data, commit uncertainty and counters beyond JavaScript Number precision.

The opt-in native integration test creates a private temporary Unixsocket-only PostgreSQL cluster, uses synthetic databases and roles, tests actual logical replication and the compiled command, and removes the cluster afterward:

```sh
python3 docker/ha/test/run-planned-switchover-smoke.py \
  --pg-bin /path/to/postgresql/bin \
  --command apps/backend/dist/modules/database-replication/failover-command.js
```

It does not use application environment files or connect to existing databases.
