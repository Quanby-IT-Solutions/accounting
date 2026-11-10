import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import pg from "pg"

test(
	"annual trial balance migration preserves saved reports and independent ledger evidence",
	{
		skip: !process.env.TRIAL_BALANCE_TEST_POSTGRES_BIN,
	},
	async () => {
		const bin = process.env.TRIAL_BALANCE_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(realpathSync(tmpdir()), "trial-balance-migration-"))
		const data = join(directory, "data")
		let started = false
		let client
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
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
			client = new pg.Client({ host: directory, user: "postgres", database: "postgres" })
			await client.connect()
			await client.query(`
			CREATE TABLE trial_balance_runs(id serial PRIMARY KEY,run_no text,total_debit numeric(16,2),total_credit numeric(16,2));
			INSERT INTO trial_balance_runs(run_no,total_debit,total_credit) VALUES('EXISTING-MONTHLY',16217439.22,16217439.22);
			CREATE TABLE gl_journal_entry_lines(id integer PRIMARY KEY);
			INSERT INTO gl_journal_entry_lines VALUES(7);
		`)
			const migration = readFileSync(
				new URL(
					"../src/migrations/20261110150000_trial_balance_annual_ledger.sql",
					import.meta.url
				),
				"utf8"
			)
			await client.query(migration)
			const original = (await client.query("SELECT * FROM trial_balance_runs WHERE id=1")).rows[0]
			assert.equal(original.report_scope, "monthly")
			assert.equal(original.ledger_snapshot_available, false)
			assert.equal(original.company_name, null)
			assert.equal(original.source_fingerprint, null)
			assert.equal(original.total_debit, "16217439.22")
			assert.equal(original.total_credit, "16217439.22")
			await client.query(`INSERT INTO trial_balance_run_ledger_lines
			(trial_balance_run_id,source_line_id,entry_id,line_no,account_code,entry_date,reference_no,description,debit_amount,credit_amount)
			VALUES(1,7,9,1,'1000','2023-12-31 12:00:00','J-9','Saved evidence',123.45,0)`)
			await client.query("DELETE FROM gl_journal_entry_lines WHERE id=7")
			await client.query(migration)
			const evidence = (await client.query("SELECT * FROM trial_balance_run_ledger_lines")).rows
			assert.equal(evidence.length, 1)
			assert.equal(evidence[0].source_line_id, 7)
			assert.equal(evidence[0].debit_amount, "123.45")
			assert.deepEqual(
				(await client.query("SELECT * FROM trial_balance_runs WHERE id=1")).rows[0],
				original
			)
			const indexes = (
				await client.query(
					"SELECT indexname FROM pg_indexes WHERE tablename='trial_balance_run_ledger_lines'"
				)
			).rows.map(row => row.indexname)
			assert.ok(indexes.includes("trial_balance_ledger_run_source_idx"))
			assert.ok(indexes.includes("trial_balance_ledger_run_account_date_idx"))
			await assert.rejects(
				client.query(`INSERT INTO trial_balance_run_ledger_lines
			(trial_balance_run_id,source_line_id,entry_id,line_no,account_code,entry_date,reference_no,description)
			VALUES(1,7,9,1,'1000',now(),'J-9','Duplicate evidence')`),
				{ code: "23505" }
			)
			await client.query("DELETE FROM trial_balance_runs WHERE id=1")
			assert.equal(
				(await client.query("SELECT count(*)::int AS n FROM trial_balance_run_ledger_lines"))
					.rows[0].n,
				0
			)
		} finally {
			await client?.end()
			if (started) run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
