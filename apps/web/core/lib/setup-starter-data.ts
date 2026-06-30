import { sql } from "drizzle-orm"

import type { createDBClient } from "@repo/db/client"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

export async function ensureStarterSetupData(
	db: ReturnType<typeof createDBClient>,
	companyId: string
) {
	const now = new Date()

	await db.execute(sql`
		INSERT INTO document_series (
			company_id,
			document_type,
			document_title,
			prefix,
			start_no,
			next_no,
			end_no,
			atp_no,
			ptu_no,
			date_issued,
			is_vat,
			is_primary,
			status,
			is_active,
			notes,
			created_at,
			updated_at
		)
		VALUES (
			${companyId},
			'invoice'::series_doc_type,
			'Invoice',
			'INV',
			5000001,
			5000001,
			5000500,
			'ATP-QACCTG-2026-0001',
			'PTU-2026-QACCTG-0001',
			'2026-06-01',
			true,
			true,
			'active'::document_series_status,
			true,
			'Starter BIR invoice series for first-login setup.',
			${now},
			${now}
		)
		ON CONFLICT DO NOTHING
	`)

	await db.execute(sql`
		INSERT INTO customers (
			company_id,
			customer_no,
			type,
			name,
			tin,
			email,
			phone,
			address,
			credit_limit,
			ar_status,
			is_protected,
			notes,
			is_active,
			created_at,
			updated_at
		)
		VALUES (
			${companyId},
			'QUANBY',
			'company'::customer_type,
			'Quanby Solutions Inc.',
			'009-761-445-000',
			'billing@quanbyit.com',
			'+63 2 8000 0000',
			'Unit 1201 Ortigas Center, Pasig City, Metro Manila',
			'150000.00',
			'good_standing'::customer_ar_status,
			true,
			'Starter customer for first-login sales and receivable setup.',
			true,
			${now},
			${now}
		)
		ON CONFLICT (company_id, customer_no)
		DO UPDATE SET
			type = EXCLUDED.type,
			name = EXCLUDED.name,
			tin = EXCLUDED.tin,
			email = EXCLUDED.email,
			phone = EXCLUDED.phone,
			address = EXCLUDED.address,
			credit_limit = EXCLUDED.credit_limit,
			ar_status = EXCLUDED.ar_status,
			is_protected = true,
			is_active = true,
			updated_at = ${now}
	`)

	const taxConfig = rows<{ id: number }>(
		await db.execute(sql`
			SELECT id
			FROM tax_configurations
			WHERE company_id = ${companyId}
				AND code = 'VAT12'
				AND is_active = true
			LIMIT 1
		`)
	)[0]
	const salesAccount = rows<{ id: number }>(
		await db.execute(sql`
			SELECT id
			FROM chart_of_accounts
			WHERE company_id = ${companyId}
				AND account_code = '4010'
				AND is_active = true
				AND is_posting_account = true
			LIMIT 1
		`)
	)[0]

	if (!taxConfig?.id || !salesAccount?.id) {
		return
	}

	await db.execute(sql`
		INSERT INTO products_services (
			company_id,
			sku,
			barcode,
			name,
			description,
			type,
			unit,
			unit_price,
			cost,
			tax_config_id,
			sales_account_id,
			inventory_account_id,
			cogs_account_id,
			discountable,
			notes,
			status,
			created_at,
			updated_at
		)
		VALUES (
			${companyId},
			'QACCTG-PLATFORM-FEE',
			'QACCTG-PLATFORM-FEE',
			'QAcctg Platform Fee',
			'Platform access and accounting service fee.',
			'service'::product_type,
			'month',
			'100.00',
			'0.00',
			${taxConfig.id},
			${salesAccount.id},
			null,
			null,
			false,
			'Starter service item for first-login invoice setup.',
			'active'::product_status,
			${now},
			${now}
		)
		ON CONFLICT (company_id, sku)
		DO UPDATE SET
			barcode = EXCLUDED.barcode,
			name = EXCLUDED.name,
			description = EXCLUDED.description,
			type = EXCLUDED.type,
			unit = EXCLUDED.unit,
			unit_price = EXCLUDED.unit_price,
			cost = EXCLUDED.cost,
			tax_config_id = EXCLUDED.tax_config_id,
			sales_account_id = EXCLUDED.sales_account_id,
			inventory_account_id = null,
			cogs_account_id = null,
			discountable = false,
			status = 'active'::product_status,
			updated_at = ${now}
	`)
}
