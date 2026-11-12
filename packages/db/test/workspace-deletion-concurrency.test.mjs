import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { Pool } from "pg"

// A private Unix-socket cluster only. Never read a deployment DATABASE_URL.
const postgresBin = process.env.WORKSPACE_DELETION_TEST_POSTGRES_BIN
const migration = readFileSync(
	new URL("../src/migrations/20261112120000_client_workspace_deletion.sql", import.meta.url),
	"utf8"
)

test(
	"workspace deletion serializes concurrent home and child assignments",
	{ skip: !postgresBin, timeout: 30000 },
	async t => {
		const directory = mkdtempSync(join(tmpdir(), "workspace-delete-"))
		const data = join(directory, "data")
		let started = false
		let pool
		let first
		let second
		const run = (command, args) => {
			const result = spawnSync(join(postgresBin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		try {
			run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-U", "postgres"])
			run("pg_ctl", [
				"-D",
				data,
				"-l",
				join(directory, "postgres.log"),
				"-o",
				`-F -k ${directory} -c listen_addresses=''`,
				"-w",
				"start",
			])
			started = true
			pool = new Pool({ host: directory, user: "postgres", database: "postgres", max: 4 })
			await pool.query(`
				CREATE TABLE companies(
					id text PRIMARY KEY, legal_name text NOT NULL,
					workspace_status text NOT NULL DEFAULT 'active',
					managing_firm_company_id text REFERENCES companies(id),
					CONSTRAINT companies_workspace_status_allowed CHECK(workspace_status IN ('active','archived'))
				);
				CREATE TABLE users(id text PRIMARY KEY, company_id text);
			`)
			await pool.query(migration)
			first = await pool.connect()
			second = await pool.connect()
			const { pid } = (await second.query("SELECT pg_backend_pid() AS pid")).rows[0]
			async function waitForSecondLock() {
				for (let attempt = 0; attempt < 100; attempt++) {
					const { rows } = await pool.query(
						"SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1",
						[pid]
					)
					if (rows[0]?.wait_event_type === "Lock") return
					await new Promise(resolve => setTimeout(resolve, 10))
				}
				throw new Error("Expected the concurrent operation to wait on the workspace row lock")
			}
			for (const [kind, assignment] of [
				["home", "INSERT INTO users(id,company_id) VALUES('new-user','race-client')"],
				[
					"child",
					"INSERT INTO companies(id,legal_name,managing_firm_company_id) VALUES('new-child','Child','race-client')",
				],
			]) {
				await t.test(`${kind} assignment wins before deletion`, async () => {
					await pool.query("TRUNCATE users,companies CASCADE")
					await pool.query(
						"INSERT INTO companies(id,legal_name) VALUES('race-client','Race client')"
					)
					await first.query("BEGIN")
					await first.query(assignment)
					await second.query("BEGIN")
					const deletion = second
						.query("UPDATE companies SET workspace_status='deleted' WHERE id='race-client'")
						.then(
							() => null,
							error => error
						)
					await waitForSecondLock()
					await first.query("COMMIT")
					const error = await deletion
					assert.equal(error?.code, "55000")
					await second.query("ROLLBACK")
					assert.equal(
						(await pool.query("SELECT workspace_status FROM companies WHERE id='race-client'"))
							.rows[0].workspace_status,
						"active"
					)
				})
				await t.test(`deletion wins before ${kind} assignment`, async () => {
					await pool.query("TRUNCATE users,companies CASCADE")
					await pool.query(
						"INSERT INTO companies(id,legal_name) VALUES('race-client','Race client')"
					)
					await first.query("BEGIN")
					await first.query(
						"UPDATE companies SET workspace_status='deleted' WHERE id='race-client'"
					)
					await second.query("BEGIN")
					const write = second.query(assignment).then(
						() => null,
						error => error
					)
					await waitForSecondLock()
					await first.query("COMMIT")
					const error = await write
					assert.equal(error?.code, "55000")
					await second.query("ROLLBACK")
					assert.equal(
						(await pool.query("SELECT workspace_status FROM companies WHERE id='race-client'"))
							.rows[0].workspace_status,
						"deleted"
					)
				})
			}
		} finally {
			if (first) {
				await first.query("ROLLBACK")
				first.release()
			}
			if (second) {
				await second.query("ROLLBACK")
				second.release()
			}
			await pool?.end()
			if (started) run("pg_ctl", ["-D", data, "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
