/**
 * Legacy invoice source tables that are intentionally kept in place.
 *
 * They are no longer declared in `schema.ts` (the active model is
 * `sales_invoice` / `purchase_invoice`), so an unfiltered Drizzle schema push
 * would treat them as deleted and DROP them with their rows. `drizzle.config.ts`
 * excludes them from push; they are only ever retired by the reviewed
 * `retire:invoice-models` command. Dependency-free so the Kit config can import it.
 */
export const LEGACY_INVOICE_TABLES = [
	"ap_invoices",
	"ap_invoice_lines",
	"ar_invoices",
	"ar_invoice_lines",
	"ar_payments",
	"ar_credit_memos",
] as const

export const SCHEMA_PUSH_PRESERVED_LEGACY_INVOICE_TABLES: readonly string[] = LEGACY_INVOICE_TABLES

export const LEGACY_INVOICE_PUSH_TABLE_FILTERS = SCHEMA_PUSH_PRESERVED_LEGACY_INVOICE_TABLES.map(
	name => `!${name}`
)
