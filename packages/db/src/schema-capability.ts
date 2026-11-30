import { sql } from "drizzle-orm"

export const DATABASE_UPDATE_MESSAGE =
	"This feature needs a database update before it can be used. Existing invoices, receipts, and books are unchanged."

export type SchemaCapability = {
	birFunctional: boolean
	unappliedReceipts: boolean
	commercialInvoice: boolean
	branchSeries: boolean
}

type Executable = {
	execute: (query: ReturnType<typeof sql>) => Promise<unknown>
}

const BIR_COLUMNS: Record<string, readonly string[]> = {
	companies: [
		"e_invoice_permit_no",
		"e_invoice_permit_issued_at",
		"e_invoice_permit_valid_until",
		"statutory_discount_account_id",
	],
	document_series: ["atp_valid_until", "loose_leaf_permit_valid_until"],
	sales_invoice: [
		"buyer_email",
		"buyer_delivery_status",
		"buyer_delivery_at",
		"send_to_buyer_on_post",
		"manual_serial",
		"downtime_reason",
		"downtime_from",
		"downtime_to",
		"group_discount_allocation",
		"offline_block_id",
	],
}

const BIR_TABLES = [
	"buyer_invoice_links",
	"invoice_delivery_events",
	"offline_number_blocks",
	"offline_number_usage",
	"branch_document_series",
] as const

const cache = new WeakMap<object, Promise<SchemaCapability>>()

function rows(result: unknown): Record<string, unknown>[] {
	if (Array.isArray(result)) return result as Record<string, unknown>[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<
			string,
			unknown
		>[]
	}
	return []
}

export function isMissingSchemaError(error: unknown) {
	const codes = new Set<string>()
	let current: unknown = error
	for (let depth = 0; current && depth < 4; depth += 1) {
		if (typeof current === "object" && current && "code" in current) {
			const code = (current as { code?: unknown }).code
			if (typeof code === "string") codes.add(code)
		}
		current = typeof current === "object" && current && "cause" in current ? current.cause : null
	}
	return codes.has("42703") || codes.has("42P01")
}

/** One information_schema read per database client. */
export function schemaCapability(db: Executable): Promise<SchemaCapability> {
	if (!db || typeof db.execute !== "function") {
		return Promise.resolve({
			birFunctional: false,
			unappliedReceipts: false,
			commercialInvoice: false,
			branchSeries: false,
		})
	}
	const cached = cache.get(db)
	if (cached) return cached
	const pending = probe(db).catch(error => {
		cache.delete(db)
		throw error
	})
	cache.set(db, pending)
	return pending
}

export function forgetSchemaCapability(db: object) {
	cache.delete(db)
}

async function probe(db: Executable): Promise<SchemaCapability> {
	const found = new Set(
		rows(
			await db.execute(sql`
				SELECT table_name AS "tableName", column_name AS "columnName"
				FROM information_schema.columns
				WHERE table_schema = current_schema()
					AND (
						(table_name = 'companies' AND column_name IN ('e_invoice_permit_no', 'e_invoice_permit_issued_at', 'e_invoice_permit_valid_until', 'statutory_discount_account_id'))
						OR (table_name = 'document_series' AND column_name IN ('atp_valid_until', 'loose_leaf_permit_valid_until'))
						OR (table_name = 'sales_invoice' AND column_name IN ('buyer_email', 'buyer_delivery_status', 'buyer_delivery_at', 'send_to_buyer_on_post', 'manual_serial', 'downtime_reason', 'downtime_from', 'downtime_to', 'group_discount_allocation', 'offline_block_id', 'series_branch_code', 'series_number'))
						OR (table_name = 'sales_payments' AND column_name IN ('company_id', 'sales_invoice_id'))
						OR (table_name = 'branches' AND column_name IN ('series_code', 'tin_branch_suffix'))
						OR (table_name = 'branch_document_series' AND column_name IN ('atp_no', 'ptu_no'))
						OR (table_name = 'offline_number_blocks' AND column_name = 'counter_scope')
					)
			`)
		).map(row => `${row.tableName}.${row.columnName}`)
	)
	const tables = new Set(
		rows(
			await db.execute(sql`
				SELECT to_regclass('buyer_invoice_links') AS buyer_invoice_links,
					to_regclass('invoice_delivery_events') AS invoice_delivery_events,
					to_regclass('offline_number_blocks') AS offline_number_blocks,
					to_regclass('offline_number_usage') AS offline_number_usage,
					to_regclass('branch_document_series') AS branch_document_series
			`)
		).flatMap(row =>
			BIR_TABLES.filter(table => {
				const value = row[table]
				return value !== null && value !== undefined
			})
		)
	)
	const nullable = rows(
		await db.execute(sql`
			SELECT is_nullable AS "nullable"
			FROM information_schema.columns
			WHERE table_schema = current_schema()
				AND table_name = 'sales_payments'
				AND column_name = 'sales_invoice_id'
		`)
	)[0]
	const commercial = rows(
		await db.execute(sql`
			SELECT EXISTS (
				SELECT 1
				FROM pg_enum
				JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
				WHERE pg_type.typname = 'series_doc_type'
					AND pg_enum.enumlabel = 'commercial_invoice'
			) AS "ready"
		`)
	)[0]
	const birFunctional =
		Object.entries(BIR_COLUMNS).every(([table, columns]) =>
			columns.every(column => found.has(`${table}.${column}`))
		) && BIR_TABLES.every(table => tables.has(table))
	const branchSeries = [
		"branches.series_code",
		"branches.tin_branch_suffix",
		"sales_invoice.series_branch_code",
		"sales_invoice.series_number",
		"branch_document_series.atp_no",
		"branch_document_series.ptu_no",
		"offline_number_blocks.counter_scope",
	].every(column => found.has(column))
	return {
		birFunctional,
		unappliedReceipts: found.has("sales_payments.company_id") && nullable?.nullable === "YES",
		commercialInvoice: commercial?.ready === true,
		branchSeries,
	}
}
