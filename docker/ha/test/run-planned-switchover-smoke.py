"""Opt-in compiled switchover test: synthetic databases in a private Unixsocket-only cluster."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--pg-bin", required=True, type=Path)
parser.add_argument("--command", required=True, type=Path, help="Built backend failover-command.js")
args = parser.parse_args()
repository = Path(__file__).resolve().parents[3]
binary = args.pg_bin.resolve()
command_path = args.command.resolve()
if not command_path.is_file():
    raise SystemExit("Build the backend switchover command first")
for name in ("initdb", "pg_ctl", "psql", "createdb"):
    if not (binary / name).is_file():
        raise SystemExit(f"PostgreSQL test binary missing: {name}")
root = Path(tempfile.mkdtemp(prefix="qcas-switchover-smoke-", dir="/tmp"))
socket = root / "socket"
socket.mkdir(mode=0o700)
port = "55445"
started = False


def run(command: list[str], *, expected=0, timeout=30):
    result = subprocess.run(command, text=True, capture_output=True, timeout=timeout)
    if result.returncode != expected:
        # Only synthetic fixture data is used; still avoid printing SQL or DSNs.
        raise AssertionError(f"Synthetic switchover smoke failed ({Path(command[0]).name}, exit {result.returncode}): {result.stderr[-2000:]}")
    return result.stdout


def psql(database: str, sql: str | None = None, *, file=None, variables=(), expected=0):
    command = [str(binary / "psql"), "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", str(socket),
               "-p", port, "-U", "ha_test", "-d", database]
    for variable in variables:
        command.extend(["-v", variable])
    command.extend(["-f", str(file)] if file else ["-c", sql or "SELECT 1"])
    return run(command, expected=expected)


def wait_replication():
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if (psql("ha_local", "SELECT count(*) FROM public.invoice_fixture").strip() == "2"
                and psql("ha_local", "SELECT count(*) FROM pg_subscription_rel WHERE srsubstate<>'r'").strip() == "0"):
            return
        time.sleep(0.1)
    raise AssertionError("Synthetic subscription did not finish initial copy")


node_prelude = r"""
const assert = require("node:assert/strict");
const {createRequire} = require("node:module");
const dependency = createRequire(process.argv[1]);
const {Pool} = dependency("pg");
const {runPlannedSwitchover} = require(process.argv[1]);
const configuration = database => ({host: process.argv[2], port: Number(process.argv[3]), user: "ha_test", database, max: 1});
const environment = {FAILOVER_SOURCE_OPERATOR_URL: "postgresql://synthetic.invalid/ha_source", FAILOVER_TARGET_OPERATOR_URL: "postgresql://synthetic.invalid/ha_local"};
const args = ["--source-database", "ha_source", "--target-database", "ha_local", "--source-app-role", "qcas_source_app", "--target-app-role", "qcas_target_app"];
const apply = [...args, "--apply", "--fence-confirmation", "ALL_WRITERS_PAUSED", "--timeout-ms", "10000"];
const dependencies = {poolFactory: side => new Pool(configuration(side === "source" ? "ha_source" : "ha_local"))};
"""


def node_test(body: str):
    source = node_prelude + "\n(async () => {\n" + body + "\n})().catch(error => { console.error(error); process.exitCode=1; });\n"
    return run(["node", "-e", source, str(command_path), str(socket), port], timeout=50)


try:
    run([str(binary / "initdb"), "-D", str(root / "data"), "-U", "ha_test", "--auth=trust",
         "--no-locale", "--encoding=UTF8", "--no-instructions"])
    run([str(binary / "pg_ctl"), "-D", str(root / "data"), "-l", str(root / "postgres.log"),
         "-o", f"-c listen_addresses='' -k {socket} -p {port} -c wal_level=logical -c max_replication_slots=6 -c max_wal_senders=6 -c max_wal_size=64MB -c min_wal_size=32MB", "-w", "start"])
    started = True
    for database in ("ha_source", "ha_local"):
        run([str(binary / "createdb"), "-h", str(socket), "-p", port, "-U", "ha_test", database])
        psql(database, "CREATE TABLE public.invoice_fixture (id bigserial PRIMARY KEY, note text NOT NULL, amount numeric(12,2), created_at timestamptz NOT NULL DEFAULT now())")
    psql("postgres", "CREATE ROLE qcas_source_app NOLOGIN; CREATE ROLE qcas_target_app NOLOGIN; ALTER ROLE qcas_target_app IN DATABASE ha_local SET default_transaction_read_only=on")
    psql("ha_source", "INSERT INTO public.invoice_fixture(note,amount) VALUES ('original-a',10.50),('original-b',99.99); SELECT setval('public.invoice_fixture_id_seq',9007199254740993,true)")
    psql("ha_local", "GRANT USAGE ON SCHEMA public TO qcas_target_app; GRANT SELECT,INSERT,UPDATE,DELETE ON public.invoice_fixture TO qcas_target_app; GRANT USAGE,SELECT,UPDATE ON SEQUENCE public.invoice_fixture_id_seq TO qcas_target_app")
    installer = repository / "apps/backend/src/modules/database-replication/failover-schema.sql"
    psql("ha_source", file=installer)
    assert psql("ha_source", "SELECT count(*) FROM pg_namespace WHERE nspname='qcas_failover'").strip() == "0"
    psql("ha_source", file=installer, variables=("apply=true", "expected_database=wrong"), expected=3)
    assert psql("ha_source", "SELECT count(*) FROM pg_namespace WHERE nspname='qcas_failover'").strip() == "0"
    for database in ("ha_source", "ha_local"):
        psql(database, file=installer, variables=("apply=true", f"expected_database={database}"))
    psql("ha_source", "CREATE PUBLICATION qcas_cloud_to_local_v1 FOR TABLE public.invoice_fixture,qcas_failover.barriers")
    psql("ha_source", "SELECT pg_create_logical_replication_slot('qcas_cloud_to_local_v1','pgoutput')")
    connection = f"host={socket} port={port} user=ha_test dbname=ha_source"
    psql("ha_local", f"CREATE SUBSCRIPTION qcas_from_cloud_v1 CONNECTION '{connection}' PUBLICATION qcas_cloud_to_local_v1 WITH (enabled=false,create_slot=false,slot_name='qcas_cloud_to_local_v1',copy_data=true)")
    psql("ha_local", "ALTER SUBSCRIPTION qcas_from_cloud_v1 ENABLE")
    wait_replication()
    node_test(r"""
const report = await runPlannedSwitchover(args, environment, dependencies);
assert.equal(report.ready,true, JSON.stringify(report));
assert.equal(report.automaticOutageFailover,false);
assert.equal(report.manualWriteRoutingRequired,true);
const audit = new Pool(configuration("ha_source"));
const client = await audit.connect();
try {
 const busy = await runPlannedSwitchover(args,environment,dependencies);
 assert.ok(busy.findings.includes("SOURCE_CLIENTS_STILL_CONNECTED"));
} finally { client.release(); await audit.end(); }
await assert.rejects(runPlannedSwitchover([...args,"--apply"],environment,dependencies),{code:"SWITCHOVER_OPERATOR_FENCE_CONFIRMATION_REQUIRED"});
""")
    assert psql("ha_source", "SELECT count(*) FROM qcas_failover.barriers").strip() == "0"
    psql("postgres", "ALTER ROLE qcas_source_app SUPERUSER")
    node_test(r"""
const report = await runPlannedSwitchover(args,environment,dependencies);
assert.ok(report.findings.includes("SOURCE_ROLE_NOT_DEDICATED"));
await assert.rejects(runPlannedSwitchover(apply,environment,dependencies),{code:"SWITCHOVER_NOT_READY"});
""")
    psql("postgres", "ALTER ROLE qcas_source_app NOSUPERUSER")
    psql("ha_local", "ALTER SUBSCRIPTION qcas_from_cloud_v1 DISABLE; UPDATE public.invoice_fixture SET note='unreplicated-local-edit' WHERE id=1; ALTER SUBSCRIPTION qcas_from_cloud_v1 ENABLE")
    node_test(r"""
await assert.rejects(runPlannedSwitchover(apply,environment,dependencies),error => error.code==="SWITCHOVER_TABLE_DATA_DIFFER" && error.state.subscriptionDisabled && !error.state.targetActivated);
""")
    assert psql("ha_local", "SELECT rolcanlogin FROM pg_roles WHERE rolname='qcas_target_app'").strip() == "f"
    assert psql("ha_local", "SELECT subenabled FROM pg_subscription WHERE subname='qcas_from_cloud_v1'").strip() == "f"
    assert psql("ha_local", "SELECT last_value FROM public.invoice_fixture_id_seq").strip() == "1"
    psql("ha_local", "UPDATE public.invoice_fixture SET note='original-a' WHERE id=1; ALTER SUBSCRIPTION qcas_from_cloud_v1 ENABLE")
    wait_replication()
    print(node_test(r"""
const result = await runPlannedSwitchover(apply,environment,dependencies);
assert.equal(result.status,"target-ready-for-manual-routing");
assert.equal(result.targetActivated,true);
assert.equal(result.sourceRemainsFenced,true);
assert.equal(result.sequencesAdvanced,1);
const local = new Pool({...configuration("ha_local"),user:"qcas_target_app"});
try {
 const inserted = await local.query("INSERT INTO public.invoice_fixture(note,amount) VALUES ('local-after-cutover',5) RETURNING id::text AS id");
 assert.equal(inserted.rows[0].id,"9007199254740994");
} finally { await local.end(); }
console.log("PASS: compiled command verifies fencing, catalog/schema and replicated barrier, rejects same-count divergent data, preserves BigInt sequences, and activates only the target after planned cutover.");
""").strip())
    assert psql("ha_source", "SELECT rolcanlogin FROM pg_roles WHERE rolname='qcas_source_app'").strip() == "f"
    assert psql("ha_source", "SELECT count(*) FROM public.invoice_fixture").strip() == "2"
    assert psql("ha_local", "SELECT subenabled FROM pg_subscription WHERE subname='qcas_from_cloud_v1'").strip() == "f"
    print("PASS: read-only default and wrong-database installer guards; no live database, URLs or environment files used.")
finally:
    if started:
        subprocess.run([str(binary / "pg_ctl"), "-D", str(root / "data"), "-m", "immediate", "-w", "stop"], capture_output=True, timeout=10)
    shutil.rmtree(root, ignore_errors=True)
