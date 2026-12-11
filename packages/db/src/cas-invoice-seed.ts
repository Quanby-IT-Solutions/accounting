import { createHash } from "node:crypto"
import {
	chmodSync,
	createReadStream,
	existsSync,
	lstatSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs"
import { basename, resolve } from "node:path"
import type pg from "pg"

import { CAS_INVOICE_SOURCE_TABLES, selectCasInvoiceTables } from "./cas-invoice-selection.js"
import {
	transformCasInvoiceTables,
	type CasInvoiceTransformOptions,
} from "./cas-invoice-transform.js"
import { readDumpTables, type DumpTable } from "./pg-dump-copy.js"

type Client = Pick<pg.Client, "query">
type ForeignKey = CasInvoiceTransformOptions["foreignKeys"][number]
type Column = {
	table_name: string
	column_name: string
	udt_name: string
	udt_schema: string
	column_default: string | null
	is_nullable: string
	is_identity: string
}
type Metadata = {
	columns: Column[]
	foreignKeys: ForeignKey[]
	primaryKeys: { table: string; columns: string[] }[]
	financeAccounts: CasInvoiceTransformOptions["financeAccounts"]
}
export type CasSeedArguments = {
	backupPath: string
	reportPath: string
	apply: boolean
	expectedDatabase?: string
}
const PLATFORM_COMPANY = "b6fe9000-253a-4a80-9fa6-000000000001"
const FORMAT = "cas-invoice-import-v1"
const allowed = new Set<string>(CAS_INVOICE_SOURCE_TABLES)
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`
const relation = (name: string) => `"public".${quoted(name)}`
const array = (value: string[] | string) =>
	Array.isArray(value) ? value : value.slice(1, -1).split(",").filter(Boolean)
const key = (values: (string | number | null)[]) =>
	JSON.stringify(values.map(value => (value === null ? null : String(value))))

export function assertCasSeedTarget(database: string) {
	if (database !== "invoicing")
		throw new Error("CAS invoice import requires the invoicing database; no changes made.")
}

export function parseCasSeedArguments(args: string[]): CasSeedArguments {
	let backupPath: string | undefined,
		reportPath: string | undefined,
		expectedDatabase: string | undefined,
		apply = false
	for (let i = 0; i < args.length; i++) {
		const flag = args[i]
		if (flag === "--apply" && !apply) apply = true
		else if (flag === "--cas-backup" && !backupPath && args[i + 1]) backupPath = args[++i]
		else if (flag === "--report-file" && !reportPath && args[i + 1]) reportPath = args[++i]
		else if (flag === "--expected-database" && !expectedDatabase && args[i + 1])
			expectedDatabase = args[++i]
		else throw new Error("Invalid CAS invoice seed arguments")
	}
	if (!backupPath || !reportPath || (apply && expectedDatabase !== "invoicing"))
		throw new Error(
			"Use --cas-backup PATH --report-file PATH; applying also requires --apply --expected-database invoicing"
		)
	if (resolve(backupPath) === resolve(reportPath))
		throw new Error("The import report must not replace the backup")
	return {
		backupPath: resolve(backupPath),
		reportPath: resolve(reportPath),
		apply,
		expectedDatabase,
	}
}

/** COPY values remain bound input text; neither dump SQL nor metacommands are executed. */
export function insertBatches(
	table: string,
	columns: string[],
	rows: DumpTable["rows"],
	maxRows = 200
) {
	if (!allowed.has(table) || !columns.length) throw new Error("Unsupported CAS import table")
	const batches: { text: string; values: (string | null)[] }[] = []
	let current: DumpTable["rows"] = [],
		bytes = 0
	const flush = () => {
		if (!current.length) return
		const values: (string | null)[] = []
		const groups = current.map(
			row =>
				`(${row
					.map(value => {
						values.push(value)
						return `$${values.length}`
					})
					.join(",")})`
		)
		batches.push({
			text: `INSERT INTO ${relation(table)} (${columns.map(quoted).join(",")}) VALUES ${groups.join(",")}`,
			values,
		})
		current = []
		bytes = 0
	}
	for (const row of rows) {
		if (row.length !== columns.length) throw new Error("CAS import column count mismatch")
		const size = row.reduce(
			(total, value) => total + (value === null ? 1 : Buffer.byteLength(value)),
			0
		)
		if (
			current.length &&
			(current.length >= maxRows ||
				(current.length + 1) * columns.length > 40_000 ||
				bytes + size > 2_000_000)
		)
			flush()
		current.push(row)
		bytes += size
	}
	flush()
	return batches
}

/** Order by actual references, including immutable archive dependencies. */
export function orderImportTables(tables: Map<string, DumpTable>, foreignKeys: ForeignKey[]) {
	const pending = new Set(
		[...tables].filter(([, table]) => table.rows.length).map(([name]) => name)
	)
	const order: string[] = []
	while (pending.size) {
		const ready = [...pending].filter(
			name =>
				!foreignKeys.some(fk => {
					if (fk.table !== name || !pending.has(fk.referencedTable)) return false
					const child = tables.get(name)!,
						parent = tables.get(fk.referencedTable)!
					const parents = new Set(
						parent.rows.map(row =>
							key(fk.referencedColumns.map(column => row[parent.columns.indexOf(column)]!))
						)
					)
					return child.rows.some(row => {
						const values = fk.columns.map(column => row[child.columns.indexOf(column)] ?? null)
						return values.every(value => value !== null) && parents.has(key(values))
					})
				})
		)
		if (!ready.length)
			throw new Error(`CAS import has cyclic foreign keys: ${[...pending].join(", ")}`)
		for (const name of ready.sort()) {
			pending.delete(name)
			order.push(name)
		}
	}
	return order
}

export function verifyEmbeddedPdfs(tables: Map<string, DumpTable>) {
	const documents = tables.get("transaction_documents")
	if (!documents) return 0
	const index = (name: string) => documents.columns.indexOf(name)
	let count = 0
	for (const row of documents.rows) {
		const encoded = row[index("pdf_bytes")]
		if (encoded === null || encoded === undefined) continue
		if (!/^\\x(?:[a-f0-9]{2})+$/i.test(encoded))
			throw new Error("CAS embedded PDF encoding is invalid")
		const bytes = Buffer.from(encoded.slice(2), "hex")
		if (
			bytes.subarray(0, 5).toString() !== "%PDF-" ||
			String(bytes.length) !== row[index("byte_size")] ||
			createHash("sha256").update(bytes).digest("hex") !== row[index("pdf_sha256")]
		)
			throw new Error("CAS embedded PDF size or SHA256 is invalid")
		count++
	}
	return count
}

/** Known numeric archive identities must agree with the remapped live invoice. */
export function assertArchiveBranchCompatibility(tables: Map<string, DumpTable>) {
	const documents = tables.get("transaction_documents"),
		invoices = tables.get("sales_invoice")
	if (!documents || !invoices) return
	const invoiceBranches = new Map(
		invoices.rows.map(row => [
			row[invoices.columns.indexOf("id")],
			row[invoices.columns.indexOf("branch_id")],
		])
	)
	for (const row of documents.rows) {
		const invoiceId = row[documents.columns.indexOf("invoice_id")]
		if (!invoiceBranches.has(invoiceId)) throw new Error("CAS archive has no live source invoice")
		const snapshot = JSON.parse(row[documents.columns.indexOf("snapshot")]!)
		const knownBranch =
			snapshot.sourceIdentity !== null && snapshot.sourceIdentity !== undefined
				? snapshot.sourceIdentity.branchId
				: typeof snapshot.receipt?.branchId === "number"
					? snapshot.receipt.branchId
					: undefined
		if (
			knownBranch !== undefined &&
			(knownBranch === null
				? invoiceBranches.get(invoiceId) !== null
				: String(knownBranch) !== invoiceBranches.get(invoiceId))
		)
			throw new Error(
				"CAS branch-bound archive needs an explicit ID translation; original snapshot preserved"
			)
	}
}

async function fileHash(path: string) {
	const hash = createHash("sha256")
	for await (const chunk of createReadStream(path)) hash.update(chunk)
	return hash.digest("hex")
}

function writeReport(path: string, report: Record<string, unknown>) {
	if (existsSync(path)) {
		if (!lstatSync(path).isFile() || JSON.parse(readFileSync(path, "utf8")).format !== FORMAT)
			throw new Error("Choose a new private import report file")
	}
	writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
	chmodSync(path, 0o600)
}

async function metadata(client: Client): Promise<Metadata> {
	const columns = (
		await client.query<Column>(
			`SELECT table_name,column_name,udt_name,udt_schema,column_default,is_nullable,is_identity FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position`
		)
	).rows
	const foreignKeys = (
		await client.query(
			`SELECT c.conrelid::regclass::text AS "table", c.confrelid::regclass::text AS "referencedTable", array_agg(a.attname::text ORDER BY x.ord) AS columns, array_agg(af.attname::text ORDER BY x.ord) AS "referencedColumns" FROM pg_constraint c JOIN LATERAL unnest(c.conkey,c.confkey) WITH ORDINALITY x(num,fnum,ord) ON true JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=x.num JOIN pg_attribute af ON af.attrelid=c.confrelid AND af.attnum=x.fnum WHERE c.contype='f' AND c.connamespace='public'::regnamespace GROUP BY c.oid`
		)
	).rows.map(row => ({
		...row,
		columns: array(row.columns),
		referencedColumns: array(row.referencedColumns),
	})) as ForeignKey[]
	const primaryKeys = (
		await client.query(
			`SELECT c.conrelid::regclass::text AS "table",array_agg(a.attname::text ORDER BY x.ord) AS columns FROM pg_constraint c JOIN LATERAL unnest(c.conkey) WITH ORDINALITY x(num,ord) ON true JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=x.num WHERE c.contype='p' AND c.connamespace='public'::regnamespace GROUP BY c.oid`
		)
	).rows.map(row => ({ ...row, columns: array(row.columns) })) as Metadata["primaryKeys"]
	const financeAccounts = (
		await client.query(
			`SELECT id,account_code,title,classification,normal_balance FROM finance_chart_accounts`
		)
	).rows
	return { columns, foreignKeys, primaryKeys, financeAccounts }
}

function projectColumns(tables: Map<string, DumpTable>, schema: Metadata) {
	const projected = new Map<string, DumpTable>(),
		omitted: string[] = []
	for (const [name, table] of tables) {
		if (!table.rows.length) continue
		if (!allowed.has(name)) throw new Error(`CAS import table not permitted: ${name}`)
		const available = schema.columns.filter(column => column.table_name === name)
		if (!available.length) throw new Error(`Target schema is missing ${name}`)
		const indexes: number[] = []
		for (const [index, column] of table.columns.entries()) {
			if (available.some(target => target.column_name === column)) indexes.push(index)
			else if (table.rows.some(row => row[index] !== null))
				throw new Error(`Target schema is missing populated column ${name}.${column}`)
			else omitted.push(`${name}.${column}`)
		}
		for (const column of available)
			if (
				column.is_nullable === "NO" &&
				!column.column_default &&
				column.is_identity === "NO" &&
				!table.columns.includes(column.column_name)
			)
				throw new Error(`Backup lacks required target column ${name}.${column.column_name}`)
		projected.set(name, {
			columns: indexes.map(index => table.columns[index]!),
			rows: table.rows.map(row => indexes.map(index => row[index]!)),
		})
	}
	return { tables: projected, omitted }
}

async function validateTargets(client: Client, tables: Map<string, DumpTable>, schema: Metadata) {
	const primary = new Map(schema.primaryKeys.map(row => [row.table, row.columns]))
	const existing = new Map<string, Record<string, unknown>[]>()
	const required = new Set([
		...tables.keys(),
		...schema.foreignKeys.filter(fk => tables.has(fk.table)).map(fk => fk.referencedTable),
	])
	for (const name of required) {
		const columns = new Set([
			...(primary.get(name) ?? []),
			...schema.foreignKeys
				.filter(fk => fk.referencedTable === name)
				.flatMap(fk => fk.referencedColumns),
		])
		if (!columns.size) throw new Error(`Import table has no primary key: ${name}`)
		existing.set(
			name,
			(
				await client.query(
					`SELECT ${[...columns].map(quoted).join(",")} FROM ${relation(name)} LIMIT 100001`
				)
			).rows
		)
		if (existing.get(name)!.length > 100000)
			throw new Error(`Target table needs an incremental import strategy: ${name}`)
	}
	for (const [name, table] of tables) {
		const pk = primary.get(name)
		if (!pk?.length) throw new Error(`Import table has no primary key: ${name}`)
		const occupied = new Set(
			existing.get(name)!.map(row => key(pk.map(column => row[column] as string)))
		)
		const planned = new Set<string>()
		for (const row of table.rows) {
			const id = key(pk.map(column => row[table.columns.indexOf(column)]!))
			if (occupied.has(id) || planned.has(id))
				throw new Error(`CAS import identity collision in ${name}; existing records preserved`)
			planned.add(id)
		}
	}
	for (const fk of schema.foreignKeys.filter(fk => tables.has(fk.table))) {
		const parent = tables.get(fk.referencedTable),
			child = tables.get(fk.table)!
		const keys = new Set([
			...(existing.get(fk.referencedTable) ?? []).map(row =>
				key(fk.referencedColumns.map(column => row[column] as string))
			),
			...(parent?.rows ?? []).map(row =>
				key(fk.referencedColumns.map(column => row[parent!.columns.indexOf(column)]!))
			),
		])
		for (const row of child.rows) {
			const values = fk.columns.map(column => row[child.columns.indexOf(column)] ?? null)
			if (values.every(value => value !== null) && !keys.has(key(values)))
				throw new Error(
					`CAS import missing dependency ${fk.table}.${fk.columns.join(",")} -> ${fk.referencedTable}`
				)
		}
	}
}

async function verifyRows(client: Client, name: string, table: DumpTable, schema: Metadata) {
	const pk = schema.primaryKeys.find(row => row.table === name)!.columns
	const types = table.columns.map(column => {
		const type = schema.columns.find(row => row.table_name === name && row.column_name === column)!
		return `${quoted(type.udt_schema)}.${quoted(type.udt_name)}`
	})
	for (const batch of insertBatches(name, table.columns, table.rows, 100)) {
		const placeholders = batch.text
			.slice(batch.text.indexOf(" VALUES ") + 8)
			.replace(
				/\$(\d+)/g,
				(_, number: string) => `$${number}::${types[(Number(number) - 1) % types.length]}`
			)
		const different = table.columns
			.map(column => `a.${quoted(column)} IS DISTINCT FROM e.${quoted(column)}`)
			.join(" OR ")
		const join = pk.map(column => `a.${quoted(column)}=e.${quoted(column)}`).join(" AND ")
		const result = await client.query(
			`WITH expected (${table.columns.map(quoted).join(",")}) AS (VALUES ${placeholders}) SELECT count(*)::int AS mismatches FROM expected e LEFT JOIN ${relation(name)} a ON ${join} WHERE a.${quoted(pk[0]!)} IS NULL OR ${different}`,
			batch.values
		)
		if (result.rows[0]?.mismatches !== 0)
			throw new Error(`CAS imported row verification failed in ${name}`)
	}
}

const MANIFEST_DDL = readFileSync(
	new URL("../src/migrations/20261203223000_invoicing_seed_imports.sql", import.meta.url),
	"utf8"
)

/** Link each verified migrated invoice to the backup's durable batch manifest. */
async function recordCasInvoiceMigration(
	client: Client,
	invoices: DumpTable,
	sourceSha256: string
) {
	const idColumn = invoices.columns.indexOf("id")
	const ids = invoices.rows.map(row => row[idColumn])
	const result = await client.query(
		`INSERT INTO public.audit_logs(company_id,branch_id,terminal_id,action,module,entity_name,entity_id,activity,new_values)
		SELECT i.company_id,i.branch_id,i.terminal_id,'create','sales-invoice','sales_invoice',i.id::text,
			'Migrated and verified original CAS invoice',jsonb_build_object(
			'actorRole','database_operator','validationScope','cas-invoice-migration',
			'validationResult','passed','migrationSourceSha256',$2::text,'sourceRecordId',i.id::text,
			'recordOrigin',i.record_origin,'invoiceNo',i.invoice_no,'status',i.status)
		FROM public.sales_invoice i WHERE i.id=ANY($1::integer[])`,
		[ids, sourceSha256]
	)
	if (result.rowCount !== ids.length)
		throw new Error("CAS invoice migration audit verification failed")
}

/** Import original records once; this never calls issuance, posting, mail or BIR services. */
export async function seedCasInvoices(client: Client, args: CasSeedArguments) {
	assertCasSeedTarget((await client.query(`SELECT current_database() AS name`)).rows[0]?.name)
	if (args.apply && args.expectedDatabase !== "invoicing")
		throw new Error("Explicit invoicing target required")
	const sourceStat = statSync(args.backupPath)
	if (!sourceStat.isFile()) throw new Error("CAS backup must be a regular file")
	if (existsSync(args.reportPath)) {
		const reportStat = statSync(args.reportPath)
		if (sourceStat.dev === reportStat.dev && sourceStat.ino === reportStat.ino)
			throw new Error("The report must not replace the backup")
	}
	const sha256 = await fileHash(args.backupPath)
	const hasManifest = (
		await client.query(`SELECT to_regclass('public.invoicing_seed_imports') IS NOT NULL AS exists`)
	).rows[0]?.exists
	if (hasManifest) {
		const previous = (
			await client.query(
				`SELECT manifest FROM public.invoicing_seed_imports WHERE source_sha256=$1`,
				[sha256]
			)
		).rows[0]?.manifest
		if (previous) {
			const report = { ...previous, alreadyImported: true }
			writeReport(args.reportPath, report)
			return report
		}
	}
	const source = await readDumpTables(args.backupPath, allowed)
	if (sha256 !== (await fileHash(args.backupPath)))
		throw new Error("CAS backup changed during inspection")
	const selected = selectCasInvoiceTables(source)
	const embeddedPdfs = verifyEmbeddedPdfs(selected.tables)
	const schema = await metadata(client)
	const platform = (
		await client.query(`SELECT id FROM companies WHERE id=$1 AND workspace_status='active'`, [
			PLATFORM_COMPANY,
		])
	).rows[0]
	if (!platform)
		throw new Error("Seed the invoicing platform account before importing client invoices")
	const transformed = transformCasInvoiceTables(selected.tables, {
		foreignKeys: schema.foreignKeys,
		financeAccounts: schema.financeAccounts,
		platformCompanyId: PLATFORM_COMPANY,
	})
	assertArchiveBranchCompatibility(transformed.tables)
	const projected = projectColumns(transformed.tables, schema)
	// Currency codes are global; keep the existing PHP definition after validating its rate.
	const currencies = projected.tables.get("gl_currencies")
	if (currencies) {
		const present = (
			await client.query(`SELECT currency_code,exchange_rate_to_php::text FROM gl_currencies`)
		).rows
		currencies.rows = currencies.rows.filter(row => {
			const previous = present.find(
				value => value.currency_code === row[currencies.columns.indexOf("currency_code")]
			)
			if (!previous) return true
			if (
				String(previous.exchange_rate_to_php) !==
				row[currencies.columns.indexOf("exchange_rate_to_php")]
			)
				throw new Error("CAS global currency rate conflicts with the target")
			return false
		})
	}
	const order = orderImportTables(projected.tables, schema.foreignKeys)
	await validateTargets(client, projected.tables, schema)
	const report: Record<string, unknown> = {
		format: FORMAT,
		source: basename(args.backupPath),
		sourceSha256: sha256,
		state: args.apply ? "prepared" : "dry-run",
		database: "invoicing",
		clients: selected.companyIds.length,
		invoiceCount: selected.tables.get("sales_invoice")!.rows.length,
		counts: Object.fromEntries(
			[...selected.tables].map(([name, table]) => [name, table.rows.length])
		),
		insertedCounts: Object.fromEntries(
			[...projected.tables].map(([name, table]) => [name, table.rows.length])
		),
		embeddedPdfs,
		cloudDocumentReferences:
			(selected.tables.get("transaction_documents")?.rows.length ?? 0) - embeddedPdfs,
		issues: selected.issues,
		changes: transformed.changes,
		idMaps: transformed.idMaps,
		omittedEmptyColumns: projected.omitted,
		sourceTableHashes: Object.fromEntries(
			[...selected.tables].map(([name, table]) => [
				name,
				createHash("sha256").update(JSON.stringify(table)).digest("hex"),
			])
		),
	}
	writeReport(args.reportPath, report)
	if (!args.apply) return report
	await client.query("BEGIN")
	try {
		await client.query("SET LOCAL lock_timeout='10s'")
		await client.query("SET LOCAL statement_timeout='180s'")
		await client.query("SET LOCAL TIME ZONE 'UTC'")
		await client.query("SET LOCAL app.series_branch_code=''")
		await client.query("SELECT pg_advisory_xact_lock(764320166)")
		await client.query(MANIFEST_DDL)
		if (
			(
				await client.query(`SELECT 1 FROM public.invoicing_seed_imports WHERE source_sha256=$1`, [
					sha256,
				])
			).rows.length
		)
			throw new Error("CAS backup was imported concurrently; rerun to read its report")
		await client.query(
			`LOCK TABLE ${order.map(relation).sort().join(",")} IN SHARE ROW EXCLUSIVE MODE`
		)
		await validateTargets(client, projected.tables, schema)
		for (const name of order)
			for (const batch of insertBatches(
				name,
				projected.tables.get(name)!.columns,
				projected.tables.get(name)!.rows
			))
				await client.query(batch.text, batch.values)
		for (const name of order) await verifyRows(client, name, projected.tables.get(name)!, schema)
		// Advancing sequences never rewinds counters or reuses imported record IDs.
		for (const name of order) {
			const pk = schema.primaryKeys.find(row => row.table === name)?.columns
			if (pk?.length !== 1) continue
			const sequence = (
				await client.query(`SELECT pg_get_serial_sequence($1,$2) AS name`, [
					`public.${name}`,
					pk[0],
				])
			).rows[0]?.name
			if (!sequence) continue
			const highest = (
				await client.query(`SELECT max(${quoted(pk[0]!)})::text AS value FROM ${relation(name)}`)
			).rows[0]?.value
			const current = (
				await client.query(
					`SELECT last_value::text AS value FROM ${sequence.split(".").map(quoted).join(".")}`
				)
			).rows[0]?.value
			if (highest && BigInt(highest) >= BigInt(current))
				await client.query(`SELECT setval($1::regclass,$2::bigint,true)`, [sequence, highest])
		}
		report.state = "completed"
		report.completedAt = new Date().toISOString()
		await client.query(
			`INSERT INTO public.invoicing_seed_imports(source_sha256,source_name,manifest) VALUES($1,$2,$3::jsonb)`,
			[sha256, basename(args.backupPath), JSON.stringify(report)]
		)
		await recordCasInvoiceMigration(client, projected.tables.get("sales_invoice")!, sha256)
		writeReport(args.reportPath, report)
		await client.query("COMMIT")
		return report
	} catch (error) {
		await client.query("ROLLBACK")
		writeReport(args.reportPath, { ...report, state: "rolled-back" })
		throw error
	}
}
