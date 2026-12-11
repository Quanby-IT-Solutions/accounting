import assert from "node:assert/strict"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { verifyPassword } from "better-auth/crypto"

import {
	parseBirOfficerArguments,
	provisionBirOfficer,
	readBirOfficerPassword,
	resolveBirOfficerDatabase,
} from "../dist/provision-bir-officer.js"

const identity = {
	expectedDatabase: "postgres",
	email: "approved-officer@example.test",
	name: "Officer",
}
const environment = {
	DATABASE_URL: "postgresql://operator@127.0.0.1/postgres",
	DB_SSL_MODE: "disable",
}
const initial = "Juniper!81-Orange"
const knownId = "d082aec3-b2a0-48c1-aad5-70cf0b5de4d8"

test("requires exact local database confirmation and accepts the password only on stdin", async () => {
	assert.deepEqual(
		parseBirOfficerArguments([
			"--expected-database",
			"postgres",
			"--email",
			" Approved-Officer@example.test ",
			"--name",
			"Officer",
		]),
		identity
	)
	assert.throws(() => parseBirOfficerArguments(["--password", initial]), /INVALID_ARGUMENTS/)
	assert.throws(() => resolveBirOfficerDatabase(environment, "wrong"), /LOCAL_DATABASE_REQUIRED/)
	assert.throws(
		() =>
			resolveBirOfficerDatabase(
				{ ...environment, DATABASE_URL: "postgres://operator@remote.example/postgres" },
				"postgres"
			),
		/LOCAL_DATABASE_REQUIRED/
	)
	assert.throws(
		() =>
			resolveBirOfficerDatabase(
				{
					...environment,
					DATABASE_URL: "postgres://operator@localhost/postgres?host=remote.example",
				},
				"postgres"
			),
		/LOCAL_DATABASE_REQUIRED/
	)
	assert.equal(resolveBirOfficerDatabase(environment, "postgres").ssl, false)
	assert.equal(await readBirOfficerPassword([Buffer.from(initial), Buffer.from("\n")]), initial)
	await assert.rejects(readBirOfficerPassword(["weak\n"]), /PASSWORD_POLICY/)
	await assert.rejects(
		readBirOfficerPassword([`${initial}\nNotASecondLine!1\n`]),
		/PASSWORD_POLICY/
	)
})

test("rejects a mismatched connected database or privileged DB roles before creating credentials", async () => {
	for (const changes of [
		{ database_name: "other" },
		{ rolsuper: true },
		{ rolcreaterole: true },
		{ rolcreatedb: true },
	]) {
		let queryCount = 0
		await assert.rejects(
			provisionBirOfficer(
				{
					connect: async () => {},
					end: async () => {},
					query: async () => {
						queryCount++
						return {
							rows: [
								{
									database_name: "postgres",
									rolsuper: false,
									rolcreaterole: false,
									rolcreatedb: false,
									...changes,
								},
							],
						}
					},
				},
				identity,
				initial,
				environment,
				{
					hash: async () => {
						throw new Error("hashed before target check")
					},
				}
			),
			/DATABASE_CONFIRMATION_FAILED/
		)
		assert.equal(queryCount, 1)
	}
})

test("provisions only a dedicated unassigned account with a usable credential, history, and audit", async () => {
	const postgres = await PGlite.create()
	try {
		await postgres.exec(`
			CREATE ROLE officer_operator;
			CREATE TABLE users (id text PRIMARY KEY,email text UNIQUE,name text,fullname text,role text,"isAdmin" boolean,
				email_verified boolean,company_id text,branch_id integer,"officeId" text,must_change_password boolean,
				password_expires_at timestamptz,is_suspended boolean,failed_login_count int,locked_at timestamptz);
			CREATE TABLE accounts (id text PRIMARY KEY,account_id text,provider_id text,user_id text REFERENCES users(id),password text);
			CREATE TABLE password_history (user_id text REFERENCES users(id),password_hash text);
			CREATE TABLE audit_logs (company_id text,action text,module text,entity_name text,entity_id text,activity text,new_values jsonb);
			GRANT SELECT,INSERT ON users,accounts,password_history,audit_logs TO officer_operator;
			SET ROLE officer_operator;
		`)
		const client = {
			connect: async () => {},
			end: async () => {},
			query: (...args) => postgres.query(...args),
		}
		const { name: dbName } = (await postgres.query("SELECT current_database() AS name")).rows[0]
		const localIdentity = { ...identity, expectedDatabase: dbName }
		const localEnvironment = {
			...environment,
			DATABASE_URL: `postgresql://operator@127.0.0.1/${dbName}`,
		}
		await assert.rejects(
			provisionBirOfficer(
				client,
				localIdentity,
				initial,
				{ ...localEnvironment, PLATFORM_ADMIN_USER_IDS: knownId },
				{ createId: () => knownId }
			),
			/ID_NOT_AVAILABLE/
		)
		assert.equal(
			await provisionBirOfficer(client, localIdentity, initial, localEnvironment, {
				createId: () => knownId,
			}),
			knownId
		)
		const [user] = (
			await postgres.query(
				'SELECT id,role,"isAdmin",company_id,branch_id,"officeId",must_change_password,is_suspended,locked_at FROM users'
			)
		).rows
		assert.deepEqual(user, {
			id: knownId,
			role: "accountant",
			isAdmin: false,
			company_id: null,
			branch_id: null,
			officeId: null,
			must_change_password: true,
			is_suspended: false,
			locked_at: null,
		})
		const [credential] = (
			await postgres.query(
				"SELECT a.provider_id,a.password,p.password_hash FROM accounts a JOIN password_history p ON p.user_id=a.user_id"
			)
		).rows
		assert.equal(credential.provider_id, "credential")
		assert.equal(credential.password, credential.password_hash)
		assert.notEqual(credential.password, initial)
		assert.equal(await verifyPassword({ hash: credential.password, password: initial }), true)
		const [audit] = (await postgres.query("SELECT entity_id,new_values FROM audit_logs")).rows
		assert.equal(audit.entity_id, knownId)
		assert.equal(audit.new_values.operatorDatabaseRole, "officer_operator")
		assert.equal(audit.new_values.grantAssigned, false)
		assert.ok(!JSON.stringify(audit).includes(initial))
		await assert.rejects(
			provisionBirOfficer(client, localIdentity, initial, localEnvironment),
			/ACCOUNT_EXISTS/
		)
		assert.equal((await postgres.query("SELECT id FROM users")).rows.length, 1)
		assert.equal((await postgres.query("SELECT entity_id FROM audit_logs")).rows.length, 1)
		await postgres.exec(
			"RESET ROLE; REVOKE INSERT ON audit_logs FROM officer_operator; SET ROLE officer_operator"
		)
		await assert.rejects(
			provisionBirOfficer(
				client,
				{ ...localIdentity, email: "second@example.test" },
				initial,
				localEnvironment
			),
			/permission denied/
		)
		for (const table of ["users", "accounts", "password_history"])
			assert.equal((await postgres.query(`SELECT 1 FROM ${table}`)).rows.length, 1)
	} finally {
		await postgres.close()
	}
})
