import { PgDialect } from "drizzle-orm/pg-core"
import { Client } from "pg"

import { inspectDocumentArchiveSchema } from "../../document-archive/schema-command"
import {
	inspectOverrideDeleteRetentionSchema,
	parseOverrideDeleteSchemaArguments,
	requireOverrideDeleteRetentionSchema,
	runOverrideDeleteSchemaCommand,
} from "./schema-command"

jest.mock("pg", () => ({ Client: jest.fn() }))
jest.mock("@repo/db/client", () => ({
	databaseConnectionOptions: jest.fn((connectionString: string) => ({ connectionString })),
}))
jest.mock("../../document-archive/schema-command", () => ({
	inspectDocumentArchiveSchema: jest.fn(),
}))

const company = {
	name: "retained_company_fk",
	columns: ["company_id"],
	targetSchema: "public",
	targetTable: "companies",
	targetColumns: ["id"],
	onDelete: "r",
	validated: true,
}
const invoice = {
	...company,
	name: "arbitrary_invoice_constraint_name",
	columns: ["invoice_id"],
	targetTable: "sales_invoice",
}
const payment = {
	...company,
	name: "arbitrary_payment_constraint_name",
	columns: ["payment_id"],
	targetTable: "sales_payments",
}
const compatible = { status: "compatible", validColumns: true }
const environment = { DATABASE_URL: "postgresql://synthetic:private@db.invalid/test_accounting" }

function fixture(keys = [company, invoice, payment], present = true) {
	let currentKeys = [...keys]
	const query = jest.fn(async (statement: string) => {
		if (statement.includes("DO $retention$")) {
			currentKeys = [company]
			return { rows: [] }
		}
		if (statement.includes("SELECT current_database()"))
			return { rows: [{ name: "test_accounting" }] }
		if (statement.includes("IS NOT NULL AS present")) return { rows: [{ present }] }
		if (statement.includes("FROM pg_constraint")) return { rows: currentKeys }
		return { rows: [] }
	})
	const client = {
		connect: jest.fn(async () => {}),
		on: jest.fn(),
		query,
		end: jest.fn(async () => {}),
	}
	jest.mocked(Client).mockImplementation(() => client as never)
	const execute = jest.fn(async statement => query(new PgDialect().sqlToQuery(statement).sql))
	return { client, query, execute }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(inspectDocumentArchiveSchema).mockResolvedValue(compatible)
})

describe("override delete archive retention schema", () => {
	it("requires an explicit safe database name for inspection and apply", () => {
		expect(parseOverrideDeleteSchemaArguments(["--help"])).toEqual({ help: true })
		for (const args of [
			[],
			["--apply"],
			["--expected-database", "bad/name"],
			["--inspect-configured"],
			["--expected-database", "safe", "--apply", "--apply"],
		])
			expect(() => parseOverrideDeleteSchemaArguments(args)).toThrow()
		expect(parseOverrideDeleteSchemaArguments(["--expected-database", "safe", "--apply"])).toEqual({
			help: false,
			apply: true,
			expectedDatabase: "safe",
		})
	})

	it("reports source foreign keys without relying on their historical constraint names", async () => {
		const f = fixture()
		await expect(inspectOverrideDeleteRetentionSchema(f)).resolves.toEqual({
			ready: false,
			incompatible: false,
			blockingSourceForeignKeys: [invoice.name, payment.name],
		})
		expect(
			f.query.mock.calls.every(
				([statement]) => !/\b(?:ALTER|UPDATE|INSERT|DELETE)\b/.test(statement)
			)
		).toBe(true)
		await expect(requireOverrideDeleteRetentionSchema(f)).rejects.toMatchObject({ status: 409 })
	})

	it("is ready when only source links are removed and the company constraint remains", async () => {
		const f = fixture([company])
		await expect(requireOverrideDeleteRetentionSchema(f)).resolves.toBeUndefined()
		await expect(inspectOverrideDeleteRetentionSchema(f)).resolves.toMatchObject({ ready: true })
	})

	it.each(
		[
			[],
			[{ ...company, onDelete: "c" }],
			[company, { ...invoice, columns: ["invoice_id", "company_id"] }],
			[company, { ...invoice, targetTable: "other_source" }],
			[company, { ...invoice, targetSchema: "other_schema" }],
			[company, { ...invoice, targetColumns: ["different_id"] }],
			[company, { ...invoice, onDelete: "a" }],
			[company, { ...invoice, validated: false }],
		].map(keys => [keys])
	)("rejects incompatible or weakened FK shape: %j", async keys => {
		await expect(inspectOverrideDeleteRetentionSchema(fixture(keys))).resolves.toMatchObject({
			ready: false,
			incompatible: true,
		})
	})

	it("does not consider a missing archive ready", async () => {
		const f = fixture([], false)
		await expect(inspectOverrideDeleteRetentionSchema(f)).resolves.toMatchObject({
			ready: false,
			incompatible: true,
		})
		expect(f.query).toHaveBeenCalledTimes(1)
	})

	it("default command inspects inside a read-only transaction without DDL", async () => {
		const f = fixture()
		await expect(
			runOverrideDeleteSchemaCommand(["--expected-database", "test_accounting"], environment)
		).resolves.toEqual({ status: "migration-required", applied: false })
		expect(f.query).toHaveBeenCalledWith("BEGIN READ ONLY")
		expect(f.query).toHaveBeenLastCalledWith("ROLLBACK")
		expect(
			f.query.mock.calls.some(([statement]) =>
				/DO \$retention\$|ALTER TABLE|DROP CONSTRAINT/.test(statement)
			)
		).toBe(false)
		expect(f.client.end).toHaveBeenCalledTimes(1)
	})

	it("applies reviewed DDL and commits only after both retention and exact archive compatibility checks", async () => {
		const f = fixture()
		await expect(
			runOverrideDeleteSchemaCommand(
				["--expected-database", "test_accounting", "--apply"],
				environment
			)
		).resolves.toEqual({ status: "compatible", applied: true })
		const ddl = f.query.mock.calls
			.map(([statement]) => statement)
			.find(statement => statement.includes("DO $retention$"))!
		expect(ddl).toContain("DROP CONSTRAINT %I")
		expect(ddl).not.toMatch(/^BEGIN;|^COMMIT;/m)
		expect(ddl).not.toMatch(
			/DISABLE TRIGGER|session_replication_role|DELETE FROM|UPDATE public|DROP TABLE/
		)
		expect(inspectDocumentArchiveSchema).toHaveBeenCalledTimes(2)
		expect(f.query).toHaveBeenLastCalledWith("COMMIT")
	})

	it("does not change an already compatible schema on explicit repeat apply", async () => {
		const f = fixture([company])
		await expect(
			runOverrideDeleteSchemaCommand(
				["--expected-database", "test_accounting", "--apply"],
				environment
			)
		).resolves.toEqual({ status: "compatible", applied: false })
		expect(f.query.mock.calls.some(([statement]) => statement.includes("DO $retention$"))).toBe(
			false
		)
	})

	it("refuses the wrong connected database before compatibility inspection or DDL", async () => {
		const f = fixture()
		await expect(
			runOverrideDeleteSchemaCommand(["--expected-database", "different", "--apply"], environment)
		).rejects.toThrow("UNEXPECTED_DATABASE")
		expect(inspectDocumentArchiveSchema).not.toHaveBeenCalled()
		expect(f.query).toHaveBeenLastCalledWith("ROLLBACK")
	})

	it("rolls DDL back if the original immutable archive guard is no longer compatible", async () => {
		const f = fixture()
		jest
			.mocked(inspectDocumentArchiveSchema)
			.mockResolvedValueOnce(compatible)
			.mockResolvedValueOnce({ status: "incompatible", validColumns: true })
		await expect(
			runOverrideDeleteSchemaCommand(
				["--expected-database", "test_accounting", "--apply"],
				environment
			)
		).rejects.toThrow("VERIFICATION_FAILED")
		expect(f.query).toHaveBeenLastCalledWith("ROLLBACK")
		expect(f.query).not.toHaveBeenCalledWith("COMMIT")
	})
})
