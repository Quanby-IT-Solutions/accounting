import {
	inspectMirrorSchema,
	MIRROR_SCHEMA_COLUMNS,
	MirrorSchemaCommandError,
	parseMirrorSchemaArguments,
	runMirrorSchemaCommand,
} from "./schema-command"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const constraints = [
	"storage_mirror_schema_pkey",
	"storage_mirror_cloud_destination_check",
	"storage_mirror_nodes_pkey",
	"storage_mirror_nodes_generation_fkey",
	"storage_mirror_nodes_id_check",
	"storage_mirror_nodes_attempts_check",
	"storage_mirror_generations_pkey",
	"storage_mirror_current_pkey",
	"storage_mirror_generations_logical_key_generation_key",
	"storage_mirror_current_generation_key",
	"storage_mirror_generations_logical_key_source_generation_fkey",
	"storage_mirror_current_logical_key_generation_fkey",
	"storage_mirror_generation_integrity",
	"storage_mirror_publication_ack",
	"storage_mirror_abandon_ack",
].map(conname => ({ conname }))
const columns = Object.entries(MIRROR_SCHEMA_COLUMNS).flatMap(([table_name, entries]) =>
	Object.entries(entries).map(([column_name, [udt_name, nullable]]) => ({
		table_name,
		column_name,
		udt_name,
		is_nullable: nullable ? "YES" : "NO",
	}))
)
function compatiblePool() {
	const query = jest.fn(async (text: string) => {
		if (text.includes("information_schema.columns")) return { rows: columns }
		if (text.includes("pg_catalog.pg_constraint")) return { rows: constraints }
		if (text.includes("SELECT version")) return { rows: [{ version: 2 }] }
		throw new Error("Unexpected SQL")
	})
	return { query, end: jest.fn().mockResolvedValue(undefined) }
}
const environment = {
	DATABASE_URL: "postgresql://synthetic-role:synthetic-pass@postgres/qaccounting",
}

describe("explicit mirror schema command", () => {
	it("defaults to catalog-only inspection and requires an explicit target rather than alternate env fallbacks", async () => {
		expect(parseMirrorSchemaArguments([])).toBe("inspect")
		const factory = jest.fn()
		await expect(
			runMirrorSchemaCommand(
				[],
				{ POSTGRES_URL: environment.DATABASE_URL },
				{ poolFactory: factory }
			)
		).rejects.toMatchObject({ code: "MIRROR_SCHEMA_EXPLICIT_DATABASE_URL_REQUIRED" })
		expect(factory).not.toHaveBeenCalled()
		const pool = {
			query: jest.fn().mockResolvedValue({ rows: [] }),
			end: jest.fn().mockResolvedValue(undefined),
		}
		await expect(
			runMirrorSchemaCommand([], environment, { poolFactory: () => pool as never })
		).resolves.toEqual({ status: "missing", version: null })
		expect(pool.query).toHaveBeenCalledTimes(1)
		expect(pool.query.mock.calls[0]![0]).toContain("information_schema.columns")
		expect(pool.end).toHaveBeenCalledTimes(1)
	})
	it("accepts only exact standalone --apply/--help arguments and help never opens a database", async () => {
		expect(parseMirrorSchemaArguments(["--apply"])).toBe("apply")
		const factory = jest.fn()
		await expect(runMirrorSchemaCommand(["--help"], {}, { poolFactory: factory })).resolves.toEqual(
			{ status: "help" }
		)
		expect(factory).not.toHaveBeenCalled()
		for (const args of [
			["--apply", "--force"],
			["--apply", "--apply"],
			["--help", "--apply"],
			["--unknown"],
			["--dry-run"],
		])
			expect(() => parseMirrorSchemaArguments(args)).toThrow(MirrorSchemaCommandError)
	})
	it("recognizes exact compatible columns/types/nullability, constraints and version without reading application data", async () => {
		const pool = compatiblePool()
		await expect(inspectMirrorSchema(pool as never)).resolves.toEqual({
			status: "compatible",
			version: 2,
		})
		for (const [query] of pool.query.mock.calls)
			expect(query).not.toMatch(
				/\b(?:users|companies|sales_invoices|storage_mirror_generations\s+WHERE)\b/
			)
	})
	it.each([
		"missing-column",
		"wrong-type",
		"wrong-nullability",
		"missing-constraint",
		"wrong-version",
	])("rejects %s rather than blessing an existing schema", async issue => {
		const pool = compatiblePool()
		if (issue === "missing-column")
			pool.query.mockResolvedValueOnce({ rows: columns.slice(1) } as never)
		if (issue === "wrong-type")
			pool.query.mockResolvedValueOnce({
				rows: columns.map((value, i) => (i === 0 ? { ...value, udt_name: "text" } : value)),
			} as never)
		if (issue === "wrong-nullability")
			pool.query.mockResolvedValueOnce({
				rows: columns.map((value, i) => (i === 0 ? { ...value, is_nullable: "YES" } : value)),
			} as never)
		if (issue === "missing-constraint")
			pool.query.mockImplementation(
				async text =>
					({
						rows: text.includes("information_schema")
							? columns
							: text.includes("pg_constraint")
								? constraints.slice(1)
								: [{ version: 2 }],
					}) as never
			)
		if (issue === "wrong-version")
			pool.query.mockImplementation(
				async text =>
					({
						rows: text.includes("information_schema")
							? columns
							: text.includes("pg_constraint")
								? constraints
								: [{ version: 3 }],
					}) as never
			)
		await expect(inspectMirrorSchema(pool as never)).resolves.toMatchObject({
			status: "incompatible",
		})
	})
	it("applies reviewed SQL only to a missing schema and verifies the result", async () => {
		const pool = compatiblePool()
		pool.query.mockResolvedValueOnce({ rows: [] } as never)
		const normal = pool.query.getMockImplementation()!
		pool.query.mockImplementation(async text =>
			text === "reviewed additive SQL" ? { rows: [] } : normal(text)
		)
		const readSql = jest.fn(() => "reviewed additive SQL")
		await expect(
			runMirrorSchemaCommand(["--apply"], environment, {
				poolFactory: () => pool as never,
				readSql,
			})
		).resolves.toEqual({ status: "applied", version: 2 })
		expect(readSql).toHaveBeenCalledTimes(2)
		expect(pool.query.mock.calls[1]![0]).toBe("reviewed additive SQL")
		expect(pool.end).toHaveBeenCalledTimes(1)
	})
	it("rerunning apply on a compatible schema is read-only", async () => {
		const pool = compatiblePool()
		const readSql = jest.fn()
		await expect(
			runMirrorSchemaCommand(["--apply"], environment, {
				poolFactory: () => pool as never,
				readSql,
			})
		).resolves.toEqual({ status: "compatible", version: 2 })
		expect(readSql).not.toHaveBeenCalled()
	})
	it("reports v1 as requiring an explicit additive upgrade and applies only the v2 SQL", async () => {
		let upgraded = false
		const pool = compatiblePool()
		pool.query.mockImplementation(async text => {
			if (text === "node upgrade SQL") {
				upgraded = true
				return { rows: [] } as never
			}
			if (text.includes("information_schema"))
				return {
					rows: upgraded
						? columns
						: columns.filter(row => row.table_name !== "storage_mirror_nodes"),
				} as never
			if (text.includes("pg_constraint")) return { rows: constraints } as never
			return { rows: [{ version: upgraded ? 2 : 1 }] } as never
		})
		await expect(inspectMirrorSchema(pool as never)).resolves.toEqual({
			status: "upgrade-required",
			version: 1,
		})
		const readSql = jest.fn((_path: string) => "node upgrade SQL")
		await expect(
			runMirrorSchemaCommand(["--apply"], environment, {
				poolFactory: () => pool as never,
				readSql,
			})
		).resolves.toEqual({ status: "applied", version: 2 })
		expect(readSql).toHaveBeenCalledTimes(1)
		expect(readSql.mock.calls[0]?.[0]).toContain("20261103020000_storage_mirror_nodes.sql")
	})
	it("does not apply SQL over incompatible tables and closes the connection after failure", async () => {
		const pool = compatiblePool()
		pool.query.mockResolvedValueOnce({ rows: columns.slice(1) } as never)
		const readSql = jest.fn()
		await expect(
			runMirrorSchemaCommand(["--apply"], environment, {
				poolFactory: () => pool as never,
				readSql,
			})
		).rejects.toMatchObject({ code: "MIRROR_SCHEMA_INCOMPATIBLE" })
		expect(readSql).not.toHaveBeenCalled()
		expect(pool.end).toHaveBeenCalledTimes(1)
	})
})
