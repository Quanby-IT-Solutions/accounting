import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import pg from "pg"

import {
	assertLegacyUserTypePushReady,
	inspectLegacyUserType,
	LEGACY_USER_TYPE_MIGRATION_URL,
	parseLegacyUserTypeArguments,
	runLegacyUserTypeRetirement,
} from "../dist/legacy-user-type.js"
import * as schema from "../dist/schema.js"

const migration = readFileSync(LEGACY_USER_TYPE_MIGRATION_URL, "utf8")

test("fresh schema uses the existing role and administrator fields without the legacy enum", () => {
	const columns = getTableColumns(schema.users)
	assert.equal(columns.userType, undefined)
	assert.equal(schema.userTypeEnum, undefined)
	assert.equal(schema.schema.userTypeEnum, undefined)
	assert.equal(columns.role.notNull, true)
	assert.deepEqual(columns.role.enum.enumValues, ["super_administrator", "accountant"])
	assert.equal(columns.role.default, "super_administrator")
	assert.equal(columns.isAdmin.notNull, true)
	assert.equal(columns.isAdmin.default, true)
})

test("schema push preflight fails before normalizers and never retires legacy data itself", async () => {
	const calls = []
	const client = {
		async query(text) {
			calls.push(text)
			return { rows: [{ legacyColumn: true, legacyEnum: true }] }
		},
	}
	await assert.rejects(assertLegacyUserTypePushReady(client), {
		code: "USER_TYPE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH",
	})
	assert.equal(calls.length, 1)
	assert.match(calls[0], /^\s*SELECT/)
	const source = readFileSync(new URL("../src/fix-enum.ts", import.meta.url), "utf8")
	assert.ok(
		source.indexOf("await assertLegacyUserTypePushReady(client)") <
			source.indexOf("const availableColumnsResult")
	)
	assert.doesNotMatch(source, /SET\s+"user_type"|columnName: "user_type"/)
	const runner = readFileSync(new URL("../src/apply-custom-migrations.ts", import.meta.url), "utf8")
	assert.match(runner, /if \(process\.env\.REMOVE_LEGACY_USER_TYPE === "1"\)/)
	assert.match(runner, /20261106090000_retire_legacy_user_type\.sql/)
	assert.doesNotMatch(migration.replace(/--[^\n]*/g, ""), /\bCASCADE\b|\bUPDATE\s+public\.users\b/i)
})

test("retirement command is read-only by default, validates its target, and gates apply before connecting", async () => {
	const calls = []
	const client = {
		async connect() {
			calls.push("connect")
		},
		async query(text) {
			calls.push(text)
			return {
				rows: text.includes("current_database")
					? [{ database: "private-test" }]
					: [{ legacyColumn: true, legacyEnum: true }],
			}
		},
		async end() {
			calls.push("end")
		},
	}
	assert.deepEqual(
		await runLegacyUserTypeRetirement(client, { apply: false }, { REMOVE_LEGACY_USER_TYPE: "1" }),
		{
			status: "pending",
			legacyColumn: true,
			legacyEnum: true,
		}
	)
	assert.ok(calls.every(text => text === "connect" || text === "end" || /^\s*SELECT/.test(text)))
	calls.length = 0
	await assert.rejects(
		runLegacyUserTypeRetirement(client, { apply: true, expectedDatabase: "private-test" }, {}),
		{
			code: "USER_TYPE_RETIREMENT_REQUIRES_ROLE_ONLY_DEPLOYMENT",
		}
	)
	assert.equal(calls.length, 0)
	await assert.rejects(
		runLegacyUserTypeRetirement(
			client,
			{ apply: true, expectedDatabase: "wrong-db" },
			{ REMOVE_LEGACY_USER_TYPE: "1" }
		),
		{
			code: "USER_TYPE_RETIREMENT_TARGET_MISMATCH",
		}
	)
	assert.ok(!calls.includes("BEGIN"))
	assert.deepEqual(parseLegacyUserTypeArguments([]), {
		help: false,
		apply: false,
		expectedDatabase: undefined,
	})
	assert.throws(() => parseLegacyUserTypeArguments(["--apply"]), {
		code: "USER_TYPE_RETIREMENT_EXPECTED_DATABASE_REQUIRED",
	})
	assert.throws(() => parseLegacyUserTypeArguments(["--expected-database", "unsafe value"]), {
		code: "USER_TYPE_RETIREMENT_EXPECTED_DATABASE_REQUIRED",
	})
})

test(
	"private PostgreSQL retirement preserves permissions and refuses unhealthy roles or dependent objects",
	{
		skip: !process.env.USER_TYPE_TEST_POSTGRES_BIN,
	},
	async t => {
		const bin = process.env.USER_TYPE_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(realpathSync(tmpdir()), "user-type-retirement-"))
		const data = join(directory, "data")
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		let started = false
		let client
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
			await client.connect()
			await client.query(`
			CREATE TYPE public.user_type AS ENUM ('SuperAdmin', 'Admin', 'User', 'Head');
			CREATE TYPE public.user_role AS ENUM ('super_administrator', 'accountant', 'legacy_unknown');
			CREATE TABLE public.users (
				id text PRIMARY KEY, role public.user_role NOT NULL, "isAdmin" boolean NOT NULL,
				user_type public.user_type DEFAULT 'SuperAdmin', company_id text, branch_id integer,
				is_suspended boolean NOT NULL DEFAULT false, updated_at timestamp NOT NULL,
				credential_marker text
			);
			INSERT INTO public.users VALUES
				('tenant-a','accountant',false,'SuperAdmin','company-a',1,false,'2026-01-01','hash-a'),
				('tenant-admin','accountant',true,'User','company-a',2,false,'2026-01-02','hash-b'),
				('platform','super_administrator',true,'Admin',NULL,NULL,false,'2026-01-03','hash-c'),
				('suspended','super_administrator',false,NULL,'company-b',3,true,'2026-01-04','hash-d');
		`)
			const preserved = (
				await client.query(
					"SELECT to_jsonb(users)-'user_type' AS value FROM public.users ORDER BY id"
				)
			).rows
			const unchanged = async () => {
				assert.deepEqual(
					(
						await client.query(
							"SELECT to_jsonb(users)-'user_type' AS value FROM public.users ORDER BY id"
						)
					).rows,
					preserved
				)
				assert.deepEqual(await inspectLegacyUserType(client), {
					status: "pending",
					legacyColumn: true,
					legacyEnum: true,
				})
			}
			await t.test("without deployment acknowledgement the drop is denied", async () => {
				await assert.rejects(
					client.query(migration),
					/USER_TYPE_RETIREMENT_REQUIRES_ROLE_ONLY_DEPLOYMENT/
				)
				await unchanged()
			})
			for (const [name, setup, error] of [
				[
					"nullable role",
					"ALTER TABLE public.users ALTER COLUMN role DROP NOT NULL",
					"REQUIRES_HEALTHY_ROLES",
				],
				[
					"unknown role",
					"UPDATE public.users SET role='legacy_unknown' WHERE id='tenant-a'",
					"REQUIRES_HEALTHY_ROLES",
				],
				["missing role", "ALTER TABLE public.users DROP COLUMN role", "REQUIRES_HEALTHY_ROLES"],
				[
					"nullable administrator flag",
					'ALTER TABLE public.users ALTER COLUMN "isAdmin" DROP NOT NULL',
					"REQUIRES_HEALTHY_ROLES",
				],
				[
					"dependent view",
					"CREATE VIEW public.legacy_access AS SELECT user_type FROM public.users",
					"COLUMN_DEPENDENCIES",
				],
				[
					"dependent local index",
					"CREATE INDEX legacy_access_idx ON public.users(user_type)",
					"COLUMN_DEPENDENCIES",
				],
				[
					"dependent check constraint",
					"ALTER TABLE public.users ADD CONSTRAINT legacy_access_check CHECK (user_type IS NULL OR user_type::text <> '')",
					"COLUMN_DEPENDENCIES",
				],
				[
					"another enum column",
					"CREATE TABLE public.legacy_access (kind public.user_type)",
					"ENUM_DEPENDENCIES",
				],
				[
					"another enum array",
					"CREATE TABLE public.legacy_access (kind public.user_type[])",
					"ENUM_DEPENDENCIES",
				],
				[
					"enum-returning function",
					"CREATE FUNCTION public.legacy_access() RETURNS public.user_type LANGUAGE sql AS 'SELECT ''SuperAdmin''::public.user_type'",
					"ENUM_DEPENDENCIES",
				],
			]) {
				await t.test(`refuses ${name} without deleting the legacy field`, async () => {
					await client.query("BEGIN")
					try {
						await client.query(setup)
						const before = (
							await client.query("SELECT to_jsonb(users) AS value FROM public.users ORDER BY id")
						).rows
						await client.query("SAVEPOINT before_retirement")
						await client.query("SELECT set_config('app.retire_legacy_user_type','true',true)")
						await assert.rejects(
							client.query(migration),
							new RegExp(`USER_TYPE_RETIREMENT_${error}`)
						)
						await client.query("ROLLBACK TO SAVEPOINT before_retirement")
						assert.deepEqual(
							(await client.query("SELECT to_jsonb(users) AS value FROM public.users ORDER BY id"))
								.rows,
							before
						)
						assert.equal((await inspectLegacyUserType(client)).legacyColumn, true)
					} finally {
						await client.query("ROLLBACK")
					}
					await unchanged()
				})
			}
			await t.test(
				"targeted apply removes only the legacy field/type and preserves every remaining user value",
				async () => {
					const result = await runLegacyUserTypeRetirement(
						new pg.Client(options),
						{
							apply: true,
							expectedDatabase: "postgres",
						},
						{ REMOVE_LEGACY_USER_TYPE: "1" }
					)
					assert.deepEqual(result, { status: "ready", legacyColumn: false, legacyEnum: false })
					assert.deepEqual(
						(await client.query("SELECT to_jsonb(users) AS value FROM public.users ORDER BY id"))
							.rows,
						preserved
					)
					await client.query(migration)
					await assertLegacyUserTypePushReady(client)
					assert.equal(
						(await client.query("SELECT count(*)::int AS count FROM public.users")).rows[0].count,
						4
					)
				}
			)
		} finally {
			await client?.end()
			if (started) run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
