import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import { getTableConfig } from "drizzle-orm/pg-core"
import pg from "pg"

import { biCompanyDashboards } from "../dist/schema.js"

const migration = readFileSync(
	new URL("../src/migrations/20261105100000_company_bi_dashboards.sql", import.meta.url),
	"utf8"
)

test("shared dashboards have a company primary key, typed definition, revision, and indexed updater", () => {
	const columns = getTableColumns(biCompanyDashboards)
	assert.equal(columns.companyId.primary, true)
	assert.equal(columns.definition.columnType, "PgJsonb")
	assert.equal(columns.definition.notNull, true)
	assert.equal(columns.revision.default, 1)
	const config = getTableConfig(biCompanyDashboards)
	assert.equal(config.foreignKeys.length, 2)
	assert.ok(config.indexes.some(index => index.config.columns[0].name === "updated_by_id"))
})

test(
	"migration is additive and company revisions permit only one competing update",
	{ skip: !process.env.COMPANY_BI_TEST_POSTGRES_BIN },
	async () => {
		const bin = process.env.COMPANY_BI_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(tmpdir(), "company-bi-schema-"))
		const data = join(directory, "data")
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		let started = false
		let client
		let competitor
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
			const options = { host: directory, user: "postgres", database: "postgres" }
			client = new pg.Client(options)
			competitor = new pg.Client(options)
			await client.connect()
			await competitor.connect()
			await client.query(`
			CREATE TABLE companies(id text PRIMARY KEY);
			CREATE TABLE users(id text PRIMARY KEY);
			CREATE TABLE bi_dashboard_widgets(id integer PRIMARY KEY, user_id text, title text);
			INSERT INTO companies VALUES ('company-a'), ('company-b');
			INSERT INTO users VALUES ('admin-a'), ('admin-b');
			INSERT INTO bi_dashboard_widgets VALUES (1, 'admin-a', 'Existing personal widget');
		`)
			await client.query(migration)
			await client.query(migration)
			assert.equal(
				(await client.query("SELECT count(*)::int AS count FROM bi_company_dashboards")).rows[0]
					.count,
				0
			)
			assert.deepEqual((await client.query("SELECT * FROM bi_dashboard_widgets")).rows, [
				{ id: 1, user_id: "admin-a", title: "Existing personal widget" },
			])
			await client.query(
				"INSERT INTO bi_company_dashboards(company_id, definition, updated_by_id) VALUES ($1, $2::jsonb, $3), ($4, $2::jsonb, $5)",
				[
					"company-a",
					JSON.stringify({ widgets: [], layouts: { lg: [] } }),
					"admin-a",
					"company-b",
					"admin-b",
				]
			)
			await assert.rejects(
				client.query(
					"INSERT INTO bi_company_dashboards(company_id, definition) VALUES ('company-a', '{}')"
				),
				{ code: "23505" }
			)
			await assert.rejects(
				client.query(
					"INSERT INTO bi_company_dashboards(company_id, definition) VALUES ('foreign-company', '{}')"
				),
				{ code: "23503" }
			)
			await assert.rejects(
				client.query("UPDATE bi_company_dashboards SET revision=0 WHERE company_id='company-a'"),
				{ code: "23514" }
			)
			await assert.rejects(
				client.query(
					"UPDATE bi_company_dashboards SET definition='[]' WHERE company_id='company-a'"
				),
				{ code: "23514" }
			)
			const updates = await Promise.all([
				client.query(
					"UPDATE bi_company_dashboards SET revision=revision+1 WHERE company_id='company-a' AND revision=1 RETURNING revision"
				),
				competitor.query(
					"UPDATE bi_company_dashboards SET revision=revision+1 WHERE company_id='company-a' AND revision=1 RETURNING revision"
				),
			])
			assert.equal(
				updates.reduce((count, update) => count + update.rowCount, 0),
				1
			)
			assert.equal(
				(
					await client.query(
						"SELECT revision FROM bi_company_dashboards WHERE company_id='company-b'"
					)
				).rows[0].revision,
				1
			)
			await client.query("DELETE FROM users WHERE id='admin-a'")
			assert.equal(
				(
					await client.query(
						"SELECT updated_by_id FROM bi_company_dashboards WHERE company_id='company-a'"
					)
				).rows[0].updated_by_id,
				null
			)
			await client.query("DELETE FROM companies WHERE id='company-a'")
			assert.deepEqual((await client.query("SELECT company_id FROM bi_company_dashboards")).rows, [
				{ company_id: "company-b" },
			])
		} finally {
			await competitor?.end()
			await client?.end()
			if (started) run("pg_ctl", ["-D", data, "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
