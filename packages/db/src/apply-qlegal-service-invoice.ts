import { readFileSync } from "node:fs"
import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import { adaptInvoiceTableSql } from "./invoice-schema.js"

const db = createDBClient()
try {
	const migration = adaptInvoiceTableSql(
		readFileSync(
			new URL("./migrations/20260914110000_qlegal_service_invoice_pdf.sql", import.meta.url),
			"utf8"
		)
	)
	await db.transaction(async tx => {
		await tx.execute(sql.raw(migration))
	})
	const result =
		await db.execute(sql`SELECT company_id, sku, name, description, unit, unit_price, vat_inclusive
		FROM products_services WHERE sku = 'QREDITS'`)
	if (!result.rows.length)
		throw new Error(
			"Migration applied, but QREDITS could not be seeded: configure the Quanby company, active VAT12 tax and 4010 service revenue account first."
		)
	console.log("QLegal invoice PDF migration applied. QREDITS:", result.rows)
} finally {
	await db.$client.end()
}
