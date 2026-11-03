"""Opt-in HA SQL smoke: isolated temporary PostgreSQL, Unix sockets only."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--pg-bin", required=True, type=Path)
parser.add_argument("--readiness-command", type=Path, help="Optional compiled backend readiness-command.js to test")
args = parser.parse_args()
repository = Path(__file__).resolve().parents[3]
binary = args.pg_bin.resolve()
for name in ("initdb", "pg_ctl", "psql", "createdb"):
    if not (binary / name).is_file():
        raise SystemExit(f"PostgreSQL test binary missing: {name}")
root = Path(tempfile.mkdtemp(prefix="qcas-ha-smoke-", dir="/tmp"))
socket = root / "socket"
socket.mkdir(mode=0o700)
port = "55443"
started = False


def run(command: list[str], *, environment=None, expected=0, timeout=20):
    result = subprocess.run(command, text=True, capture_output=True, env=environment, timeout=timeout)
    if result.returncode != expected:
        # This fixture contains synthetic data only, but do not print SQL/DSNs.
        raise AssertionError(f"Synthetic smoke command failed ({Path(command[0]).name}, exit {result.returncode})")
    return result.stdout


def psql(database: str, sql: str | None = None, *, file=None, variables=(), environment=None, expected=0):
    command = [str(binary / "psql"), "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", str(socket),
               "-p", port, "-U", "ha_test", "-d", database]
    for variable in variables:
        command.extend(["-v", variable])
    command.extend(["-f", str(file)] if file else ["-c", sql or "SELECT 1"])
    return run(command, environment=environment, expected=expected)


try:
    run([str(binary / "initdb"), "-D", str(root / "data"), "-U", "ha_test", "--auth=trust",
         "--no-locale", "--encoding=UTF8", "--no-instructions"])
    run([str(binary / "pg_ctl"), "-D", str(root / "data"), "-l", str(root / "postgres.log"),
         "-o", f"-c listen_addresses='' -k {socket} -p {port} -c wal_level=logical -c max_replication_slots=6 -c max_wal_senders=6 -c max_wal_size=64MB -c min_wal_size=32MB", "-w", "start"])
    started = True
    for database in ("ha_source", "ha_local", "ha_laptop"):
        run([str(binary / "createdb"), "-h", str(socket), "-p", port, "-U", "ha_test", database])
        psql(database, "CREATE TABLE public.invoice_fixture (id serial PRIMARY KEY, note text NOT NULL)")
    psql("ha_source", "CREATE TABLE public.unkeyed_fixture (note text)")
    psql("postgres", "CREATE ROLE ha_audit LOGIN")
    service = root / "services.conf"
    service.write_text("\n".join(
        f"[{name}]\nhost={socket}\nport={port}\ndbname=ha_source\nuser={user}\n"
        for name, user in (("source", "ha_test"), ("audit", "ha_audit"))
    ))
    service.chmod(0o600)
    for name in ("source", "audit"):
        report = json.loads(run(["sh", str(repository / "docker/ha/check-database.sh"), "--service", name,
            "--database", "ha_source", "--service-file", str(service)], environment={**os.environ, "PATH": f"{binary}:{os.environ['PATH']}"}))
        assert report["database"] == "ha_source"
        assert report["walLevel"] == "logical"
        assert report["applicationTableCount"] == 2
        assert report["sequenceCount"] == 1
        assert report["automaticFailoverConfigured"] is False
        assert report["roleCanReplicate"] is (name == "source")
        assert any(not table["updateDeleteReplicationReady"] for table in report["tables"])
    run(["sh", str(repository / "docker/ha/check-database.sh"), "--service", "source", "--database", "wrong_database",
         "--service-file", str(service)], environment={**os.environ, "PATH": f"{binary}:{os.environ['PATH']}"}, expected=1)

    publisher = repository / "docker/ha/publisher.sql.example"
    subscriber = repository / "docker/ha/subscriber.sql.example"
    psql("ha_source", file=publisher)
    psql("ha_local", file=subscriber)
    assert psql("ha_source", "SELECT count(*) FROM pg_publication").strip() == "0"
    assert psql("ha_local", "SELECT count(*) FROM pg_subscription").strip() == "0"
    variables = ("apply=true", "expected_database=ha_source", "application_schema=public")
    psql("ha_source", file=publisher, variables=variables, expected=3)
    assert psql("ha_source", "SELECT count(*) FROM pg_publication").strip() == "0"
    psql("ha_source", "DROP TABLE public.unkeyed_fixture")
    psql("ha_source", file=publisher, variables=variables)
    assert psql("ha_source", "SELECT count(*) FROM pg_publication_tables").strip() == "1"
    assert psql("postgres", "SELECT count(*) FROM pg_publication").strip() == "0"

    connection = f"host={socket} port={port} user=ha_test dbname=ha_source"
    subscription_variables = ("apply=true", "expected_database=ha_local", "application_schema=public")
    environment = {**os.environ, "QCAS_SOURCE_REPLICATION_CONNINFO": connection}
    psql("ha_local", file=subscriber, variables=subscription_variables, environment=environment, expected=3)
    assert psql("ha_local", "SELECT count(*) FROM pg_subscription").strip() == "0"
    subscription_variables += ("slot_name=qcas_cloud_to_local_v1",)
    psql("ha_local", "INSERT INTO public.invoice_fixture(note) VALUES ('must-preserve')")
    psql("ha_local", file=subscriber, variables=subscription_variables, environment=environment, expected=3)
    assert psql("ha_local", "SELECT count(*) FROM pg_subscription").strip() == "0"
    psql("ha_local", "TRUNCATE public.invoice_fixture")
    psql("ha_local", file=subscriber, variables=subscription_variables, environment=environment)
    assert psql("ha_local", "SELECT subenabled FROM pg_subscription").strip() == "f"
    assert psql("ha_source", "SELECT count(*) FROM pg_replication_slots").strip() == "0"
    psql("ha_source", "SELECT pg_create_logical_replication_slot('qcas_cloud_to_local_v1', 'pgoutput')")
    psql("ha_source", "INSERT INTO public.invoice_fixture(note) VALUES ('preserved-original-key')")
    psql("ha_local", "ALTER SUBSCRIPTION qcas_from_cloud_v1 ENABLE")
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if psql("ha_local", "SELECT count(*) FROM public.invoice_fixture").strip() == "1":
            break
        time.sleep(0.2)
    else:
        raise AssertionError("Synthetic logical replication did not copy the fixture")
    assert psql("ha_local", "SELECT note FROM public.invoice_fixture").strip() == "preserved-original-key"
    # A second independent subscriber needs a second source slot. They can share
    # a publication; exercise a configurable publication name here as well.
    psql("ha_source", file=publisher, variables=variables + ("publication_name=qcas_smoke_laptop_publication_v1",))
    laptop_variables = ("apply=true", "expected_database=ha_laptop", "application_schema=public",
                        "publication_name=qcas_smoke_laptop_publication_v1", "subscription_name=qcas_laptop_from_cloud_v1",
                        "slot_name=qcas_cloud_to_laptop_v1")
    psql("ha_laptop", file=subscriber, variables=laptop_variables, environment=environment)
    assert psql("ha_laptop", "SELECT subslotname FROM pg_subscription WHERE subname='qcas_laptop_from_cloud_v1'").strip() == "qcas_cloud_to_laptop_v1"
    psql("ha_source", "SELECT pg_create_logical_replication_slot('qcas_cloud_to_laptop_v1','pgoutput')")
    psql("ha_laptop", "ALTER SUBSCRIPTION qcas_laptop_from_cloud_v1 ENABLE")
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if (psql("ha_laptop", "SELECT count(*) FROM public.invoice_fixture").strip() == "1"
                and psql("ha_laptop", "SELECT count(*) FROM pg_subscription_rel WHERE srsubstate<>'r'").strip() == "0"):
            break
        time.sleep(0.1)
    else:
        raise AssertionError("Second synthetic logical subscriber did not copy the fixture")
    psql("ha_source", "INSERT INTO public.invoice_fixture(note) VALUES ('shared-publication-independent-slots')")
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if all(psql(database, "SELECT count(*) FROM public.invoice_fixture").strip() == "2"
               for database in ("ha_local", "ha_laptop")):
            break
        time.sleep(0.1)
    else:
        raise AssertionError("Independent synthetic subscribers did not both receive new rows")
    assert psql("ha_source", "SELECT count(*) FROM pg_replication_slots WHERE active").strip() == "2"
    if args.readiness_command:
        command_path = args.readiness_command.resolve()
        if not command_path.is_file():
            raise AssertionError("Build the backend readiness command before the native Node smoke")
        node_test = r"""
const assert = require("node:assert/strict");
const {createRequire} = require("node:module");
const command = process.argv[1];
const dependency = createRequire(command);
const {Pool} = dependency("pg");
const {runDatabaseReadinessCommand} = require(command);
const environment = {DATABASE_URL: "postgresql://synthetic.invalid/ha_source"};
const factory = role => ({poolFactory: () => new Pool({host: process.argv[2], port: Number(process.argv[3]), user: role, database: "ha_source", max: 1})});
(async () => {
 for (const role of ["ha_test", "ha_audit"]) {
  const result = await runDatabaseReadinessCommand(["--expected-database", "ha_source"], environment, factory(role));
  assert.equal(result.status, "report");
  assert.equal(result.report.database, "ha_source");
  assert.equal(result.report.walLevel, "logical");
  assert.equal(result.report.inRecovery, false);
  assert.equal(result.report.roleCanReplicate, role === "ha_test");
  assert.equal(result.report.automaticFailoverConfigured, false);
 }
 await assert.rejects(runDatabaseReadinessCommand(["--expected-database", "wrong_database"], environment, factory("ha_test")), {code: "DATABASE_READINESS_UNEXPECTED_DATABASE"});
 console.log("PASS: compiled backend Node readiness command on temporary native PostgreSQL, including limited-role and wrong-database guards.");
})().catch(() => {console.error("Native Node readiness smoke failed"); process.exitCode=1});
"""
        print(run(["node", "-e", node_test, str(command_path), str(socket), port]).strip())
    print("PASS: native PostgreSQL metadata preflight (including limited audit role), wrong-target and explicit-slot guards, disabled templates, unkeyed/nonempty refusal, scoped publication and two independent logical subscribers.")
finally:
    if started:
        subprocess.run([str(binary / "pg_ctl"), "-D", str(root / "data"), "-m", "immediate", "-w", "stop"], capture_output=True, timeout=10)
    shutil.rmtree(root, ignore_errors=True)
