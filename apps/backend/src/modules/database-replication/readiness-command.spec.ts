import { EventEmitter } from "node:events"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Pool } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

import { parseReadinessArguments, runDatabaseReadinessCommand } from "./readiness-command"
import { DATABASE_READINESS_METADATA_SQL } from "./readiness-query"

jest.mock("@repo/db/client", () => ({ databaseConnectionOptions: jest.fn() }))
jest.mock("pg", () => ({ Pool: jest.fn() }))

const environment = {
	DATABASE_URL: "postgresql://synthetic:private-value@cloud.invalid/accounting_pos",
	DB_SSL_MODE: "verify-full",
}
const arguments_ = ["--expected-database", "accounting_pos"]
const report = {
	database: "accounting_pos",
	inRecovery: false,
	automaticFailoverConfigured: false,
	operatorActionsRequired: true,
}

function fixture({ database = "accounting_pos", failure = false } = {}) {
	const client = Object.assign(new EventEmitter(), {
		query: jest.fn(async ({ text }) => {
			if (failure) throw new Error(environment.DATABASE_URL)
			if (text === "SELECT current_database() AS database") return { rows: [{ database }] }
			if (text === DATABASE_READINESS_METADATA_SQL) return { rows: [{ report }] }
			return { rows: [] }
		}),
		release: jest.fn(),
	})
	const pool = Object.assign(new EventEmitter(), {
		connect: jest.fn(async () => client),
		end: jest.fn(async () => {}),
	})
	const poolFactory = jest.fn(() => pool as never)
	return { client, pool, poolFactory }
}

describe("standalone database replication readiness command", () => {
	it("needs explicit DATABASE_URL and expected database without loading any fallback", async () => {
		const f = fixture()
		await expect(runDatabaseReadinessCommand(arguments_, {}, f)).rejects.toMatchObject({
			code: "DATABASE_READINESS_EXPLICIT_DATABASE_URL_REQUIRED",
		})
		await expect(runDatabaseReadinessCommand([], environment, f)).rejects.toMatchObject({
			code: "DATABASE_READINESS_EXPECTED_DATABASE_REQUIRED",
		})
		expect(f.poolFactory).not.toHaveBeenCalled()
		await expect(runDatabaseReadinessCommand(["--help"], {}, f)).resolves.toEqual({
			status: "help",
		})
	})
	it.each([
		["--expected-database", "accounting_pos", "--expected-database", "other"],
		["--expected-database", "accounting_pos", "--schema", "public; DROP TABLE users"],
		["--expected-database", "postgres://do-not-paste-a-url"],
		["--expected-database"],
		["--unexpected", "value"],
	])("rejects ambiguous or invalid arguments: %j", (...args) => {
		expect(() => parseReadinessArguments(args)).toThrow()
	})
	it("holds one read-only transaction with catalog search path, timeouts and parameterized schema", async () => {
		const f = fixture()
		await expect(
			runDatabaseReadinessCommand([...arguments_, "--schema", "accounting"], environment, f)
		).resolves.toEqual({ status: "report", report })
		expect(f.poolFactory).toHaveBeenCalledWith(environment.DATABASE_URL, environment)
		const calls = f.client.query.mock.calls.map(([config]) => config)
		expect(calls[0].text).toBe("BEGIN READ ONLY")
		expect(calls.map(call => call.text)).toContain("SET LOCAL statement_timeout = '5s'")
		expect(calls.map(call => call.text)).toContain("SET LOCAL search_path = pg_catalog")
		expect(calls.find(call => call.text === DATABASE_READINESS_METADATA_SQL)).toMatchObject({
			values: ["accounting"],
			query_timeout: 5000,
		})
		expect(calls.at(-1)?.text).toBe("ROLLBACK")
		expect(f.client.release).toHaveBeenCalledWith(false)
		expect(f.pool.end).toHaveBeenCalled()
	})
	it("refuses a wrong database before querying schema metadata and closes the session", async () => {
		const f = fixture({ database: "another_database" })
		await expect(runDatabaseReadinessCommand(arguments_, environment, f)).rejects.toMatchObject({
			code: "DATABASE_READINESS_UNEXPECTED_DATABASE",
		})
		expect(
			f.client.query.mock.calls.some(([config]) => config.text === DATABASE_READINESS_METADATA_SQL)
		).toBe(false)
		expect(f.client.release).toHaveBeenCalledWith(true)
		expect(f.pool.end).toHaveBeenCalled()
	})
	it("uses the shared TLS resolver and a bounded independent Pool", async () => {
		const f = fixture()
		jest.mocked(databaseConnectionOptions).mockReturnValue({
			connectionString: environment.DATABASE_URL,
			ssl: { rejectUnauthorized: true },
		})
		jest.mocked(Pool).mockImplementation(() => f.pool as never)
		await expect(runDatabaseReadinessCommand(arguments_, environment)).resolves.toEqual({
			status: "report",
			report,
		})
		expect(databaseConnectionOptions).toHaveBeenCalledWith(environment.DATABASE_URL, environment)
		expect(Pool).toHaveBeenCalledWith(
			expect.objectContaining({
				max: 1,
				connectionTimeoutMillis: 5000,
				ssl: { rejectUnauthorized: true },
			})
		)
	})
	it("sanitizes connection/query errors rather than exposing private URLs", async () => {
		const f = fixture({ failure: true })
		await expect(runDatabaseReadinessCommand(arguments_, environment, f)).rejects.toMatchObject({
			code: "DATABASE_READINESS_CHECK_FAILED",
			message: "DATABASE_READINESS_CHECK_FAILED",
		})
		expect(f.client.release).toHaveBeenCalledWith(true)
		expect(f.pool.end).toHaveBeenCalled()
	})
	it("handles checked-out client errors without an unhandled event and destroys that session", async () => {
		const f = fixture()
		f.client.query.mockImplementation(async ({ text }) => {
			if (text === "SELECT current_database() AS database")
				return { rows: [{ database: "accounting_pos" }] }
			if (text === DATABASE_READINESS_METADATA_SQL) {
				f.client.emit("error", new Error("synthetic connection interruption"))
				return { rows: [{ report }] }
			}
			return { rows: [] }
		})
		await expect(runDatabaseReadinessCommand(arguments_, environment, f)).resolves.toEqual({
			status: "report",
			report,
		})
		expect(f.client.release).toHaveBeenCalledWith(true)
	})
	it("keeps the host psql report and runtime-image metadata query in parity", () => {
		const source = readFileSync(
			resolve(__dirname, "../../../../../docker/ha/preflight.sql"),
			"utf8"
		)
		const sql = source
			.slice(source.indexOf("WITH application_tables AS ("), source.indexOf("\\else"))
			.replace(/\r\n/g, "\n")
			.trim()
			.replaceAll(":'application_schema'", "$1")
		expect(
			DATABASE_READINESS_METADATA_SQL.trim().replace(
				") AS report\nFROM role_capabilities",
				")\nFROM role_capabilities"
			)
		).toBe(sql)
	})
})
