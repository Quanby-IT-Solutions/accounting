import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { workspaceCompanySql } from "@/common/security/workspace-sql"

import {
	buildInventoryListing,
	manilaToday,
	parseInventoryCount,
	validInventoryDate,
	type InventoryAccountRow,
	type InventorySourceRow,
} from "./inventory-listing.model"
import type { DataSession } from "./types"

function rows<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return (result as { rows?: T[] }).rows ?? []
	return []
}

type Company = { id: string | null; name: string; tin: string; allowed: boolean }
class InventoryCountConflictError extends Error {}
async function getCompany(db: ReturnType<typeof createDBClient>, userId: string) {
	return rows<Company>(
		await db.execute(sql`
		SELECT c.id, c.legal_name AS name, c.tin,
			(NOT u.is_suspended AND u.locked_at IS NULL AND
			 (u.role::text = 'super_administrator' OR EXISTS (
				SELECT 1 FROM user_page_access pa
				WHERE pa.user_id = u.id AND pa.route_path = '/accounting/products-services'
			 ))) AS allowed
		FROM users u LEFT JOIN companies c ON c.id = ${workspaceCompanySql(userId)}
		WHERE u.id = ${userId} LIMIT 1
	`)
	)[0]
}

function accessError(company: Company | undefined): Response | null {
	if (!company?.allowed)
		return Response.json(
			{ message: "You do not have access to inventory records." },
			{ status: 403 }
		)
	if (!company.id)
		return Response.json(
			{ message: "Set up your company before using inventory records." },
			{ status: 409 }
		)
	return null
}

export async function GET(session: DataSession, request: Request): Promise<Response> {
	if (!session?.user?.id)
		return Response.json({ message: "Authentication required." }, { status: 401 })
	const asOf = new URL(request.url).searchParams.get("asOf") ?? manilaToday()
	if (!validInventoryDate(asOf))
		return Response.json(
			{ message: "As-of date must be a valid date on or before today in Manila." },
			{ status: 400 }
		)
	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		const denied = accessError(company)
		if (denied) return denied
		const companyId = company!.id!
		// GL timestamps are stored without a zone, with UTC values supplied by the app.
		// Boundaries represent Manila business dates and preserve the company/date index.
		const end = new Date(new Date(`${asOf}T00:00:00+08:00`).getTime() + 86_400_000)
		const yearStart = new Date(`${asOf.slice(0, 4)}-01-01T00:00:00+08:00`)
		const openingRef = `JE-SETUP-${
			companyId
				.replace(/[^a-zA-Z0-9]/g, "")
				.slice(0, 10)
				.toUpperCase() || "SETUP"
		}`
		const [itemResult, accountResult] = await db.transaction(
			async tx =>
				Promise.all([
					tx.execute(sql`
				SELECT p.id, p.sku, p.barcode, p.name, p.description, COALESCE(ic.unit, p.unit) AS unit, p.status::text,
					p.unit AS "catalogUnit", p.type::text AS "itemType", ia.account_code AS "currentInventoryAccountCode",
					ia.id AS "currentInventoryAccountId", ia.account_name AS "currentInventoryAccountName",
					ic.quantity, ic.unit_cost AS "unitCost", p.cost AS "catalogUnitCost",
					ic.counted_on::text AS "countedOn", ic.location, ic.notes,
					CASE WHEN ic.id IS NOT NULL THEN ic.inventory_account_code ELSE ia.account_code END AS "inventoryAccountCode",
					CASE WHEN ic.id IS NOT NULL THEN ic.inventory_account_name ELSE ia.account_name END AS "inventoryAccountName",
					ca.account_code AS "cogsAccountCode"
				FROM products_services p
				LEFT JOIN LATERAL (
					SELECT c.* FROM product_inventory_counts c
					WHERE c.company_id = ${companyId} AND c.product_service_id = p.id AND c.counted_on <= ${asOf}::date
					ORDER BY c.counted_on DESC, c.id DESC LIMIT 1
				) ic ON true
				LEFT JOIN chart_of_accounts ia ON ia.id = p.inventory_account_id AND ia.company_id = p.company_id
				LEFT JOIN chart_of_accounts ca ON ca.id = p.cogs_account_id AND ca.company_id = p.company_id
				WHERE p.company_id = ${companyId} AND (p.type = 'product' OR ic.id IS NOT NULL)
				AND (p.created_at < ${end} OR ic.id IS NOT NULL)
				ORDER BY p.sku ASC, p.id ASC
			`),
					tx.execute(sql`
				WITH relevant_codes AS (
					SELECT '1300'::text AS code
					UNION SELECT ca.account_code FROM chart_of_accounts ca
					WHERE ca.company_id = ${companyId} AND ca.account_type = 'asset' AND ca.is_posting_account = true
					AND ca.account_name ~* '(^|[^[:alnum:]])(inventory|inventories|merchandise|raw materials|finished goods|work in process|work in progress|goods in transit)([^[:alnum:]]|$)'
					UNION SELECT ca.account_code FROM products_services p
					JOIN chart_of_accounts ca ON ca.id = p.inventory_account_id AND ca.company_id = p.company_id
					WHERE p.company_id = ${companyId} AND p.type = 'product' AND p.created_at < ${end}
					UNION SELECT ic.inventory_account_code FROM product_inventory_counts ic
					WHERE ic.company_id = ${companyId} AND ic.counted_on <= ${asOf}::date AND ic.inventory_account_code IS NOT NULL
				), account_sources AS (
					SELECT rc.code, ca.id, COALESCE(ca.account_name, f.title,
						(SELECT ic.inventory_account_name FROM product_inventory_counts ic
						 WHERE ic.company_id = ${companyId} AND ic.inventory_account_code = rc.code
						 AND ic.counted_on <= ${asOf}::date ORDER BY ic.counted_on DESC, ic.id DESC LIMIT 1), rc.code) AS name,
						f.id AS finance_id
					FROM relevant_codes rc
					LEFT JOIN chart_of_accounts ca ON ca.company_id = ${companyId} AND ca.account_code = rc.code
					LEFT JOIN finance_chart_accounts f ON f.account_code = rc.code
					WHERE ca.id IS NOT NULL OR f.id IS NOT NULL
				), balances AS (
					SELECT l.account_id,
						ROUND(COALESCE(SUM(l.debit_amount - l.credit_amount) FILTER (WHERE je.entry_date < ${yearStart}), 0), 2) AS opening,
						ROUND(COALESCE(SUM(l.debit_amount) FILTER (WHERE je.entry_date >= ${yearStart}), 0), 2) AS debits,
						ROUND(COALESCE(SUM(l.credit_amount) FILTER (WHERE je.entry_date >= ${yearStart}), 0), 2) AS credits,
						ROUND(SUM(l.debit_amount - l.credit_amount), 2) AS balance,
						COUNT(DISTINCT je.id) FILTER (WHERE je.status = 'Reversed') AS reversed_count
					FROM gl_journal_entries je JOIN gl_journal_entry_lines l ON l.entry_id = je.id
					WHERE je.status IN ('Posted', 'Reversed') AND je.entry_date < ${end}
					AND (je.company_id = ${companyId} OR (
						je.company_id IS NULL AND je.reference_no = ${openingRef}
						AND EXISTS (SELECT 1 FROM users creator WHERE creator.id = je.created_by_id AND creator.company_id = ${companyId})
					))
					AND l.account_id IN (SELECT finance_id FROM account_sources WHERE finance_id IS NOT NULL)
					GROUP BY l.account_id
				)
				SELECT a.id AS "accountId", a.code AS "accountCode", a.name AS "accountName",
					(a.finance_id IS NOT NULL) AS "ledgerAvailable",
					COALESCE(b.opening, 0)::text AS "openingBalance", COALESCE(b.debits, 0)::text AS "periodDebits",
					COALESCE(b.credits, 0)::text AS "periodCredits", COALESCE(b.balance, 0)::text AS "ledgerBalance",
					COALESCE(b.reversed_count, 0)::int AS "reversedOriginalCount"
				FROM account_sources a LEFT JOIN balances b ON b.account_id = a.finance_id ORDER BY a.code
			`),
				]),
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
		return Response.json(
			buildInventoryListing(
				{ id: companyId, name: company!.name, tin: company!.tin },
				asOf,
				rows<InventorySourceRow>(itemResult),
				rows<InventoryAccountRow>(accountResult)
			)
		)
	} catch (error) {
		console.error("[inventory-listing GET]", error)
		return Response.json(
			{
				message:
					error instanceof Error && error.message.includes("supported reporting range")
						? error.message
						: "The inventory listing could not be loaded. Please try again.",
			},
			{ status: 500 }
		)
	}
}

export async function POST_COUNT(session: DataSession, request: Request): Promise<Response> {
	if (!session?.user?.id)
		return Response.json({ message: "Authentication required." }, { status: 401 })
	let input: ReturnType<typeof parseInventoryCount>
	try {
		input = parseInventoryCount(await request.json())
	} catch (error) {
		return Response.json(
			{ message: error instanceof Error ? error.message : "Invalid inventory count." },
			{ status: 400 }
		)
	}
	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		const denied = accessError(company)
		if (denied) return denied
		const companyId = company!.id!
		const record = await db.transaction(async tx => {
			// Lock the owned product, serializing same-product count edits and their audit records.
			const product = rows<{
				id: number
				unit: string
				inventoryAccountId: number | null
				inventoryAccountCode: string | null
				inventoryAccountName: string | null
			}>(
				await tx.execute(sql`
				SELECT p.id, p.unit, ia.id AS "inventoryAccountId", ia.account_code AS "inventoryAccountCode", ia.account_name AS "inventoryAccountName"
				FROM products_services p LEFT JOIN chart_of_accounts ia ON ia.id = p.inventory_account_id AND ia.company_id = p.company_id
				WHERE p.id = ${input.productServiceId} AND p.company_id = ${companyId} AND p.type = 'product'
				FOR UPDATE OF p
			`)
			)[0]
			if (!product) return null
			if (
				product.unit !== input.expectedUnit ||
				product.inventoryAccountId !== input.expectedInventoryAccountId
			)
				throw new InventoryCountConflictError(
					"This product's unit or inventory account changed after the listing was loaded. Refresh the listing, review the product, and record the count again."
				)
			const before =
				rows<Record<string, unknown>>(
					await tx.execute(sql`
				SELECT * FROM product_inventory_counts
				WHERE company_id = ${companyId} AND product_service_id = ${input.productServiceId} AND counted_on = ${input.countedOn}::date
			`)
				)[0] ?? null
			const saved = rows<Record<string, unknown>>(
				await tx.execute(sql`
				INSERT INTO product_inventory_counts (
					company_id, product_service_id, counted_on, quantity, unit_cost, unit, location, notes,
					inventory_account_id, inventory_account_code, inventory_account_name, created_by_id, updated_by_id
				) VALUES (
					${companyId}, ${input.productServiceId}, ${input.countedOn}::date, ${input.quantity}, ${input.unitCost}, ${product.unit}, ${input.location}, ${input.notes},
					${product.inventoryAccountId}, ${product.inventoryAccountCode}, ${product.inventoryAccountName}, ${session.user.id}, ${session.user.id}
				)
				ON CONFLICT (company_id, product_service_id, counted_on) DO UPDATE SET
					quantity = EXCLUDED.quantity, unit_cost = EXCLUDED.unit_cost, unit = EXCLUDED.unit, location = EXCLUDED.location, notes = EXCLUDED.notes,
					inventory_account_id = EXCLUDED.inventory_account_id, inventory_account_code = EXCLUDED.inventory_account_code,
					inventory_account_name = EXCLUDED.inventory_account_name, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()
				RETURNING *
			`)
			)[0]
			if (!saved) throw new Error("Inventory count was not saved.")
			await tx.execute(sql`
				INSERT INTO audit_logs (company_id, user_id, action, module, entity_name, entity_id, activity, old_values, new_values)
				VALUES (${companyId}, ${session.user.id}, ${before ? "update" : "create"}::audit_action, 'products-services', 'product_inventory_counts',
					${String(saved.id)}, ${`${before ? "Updated" : "Recorded"} physical inventory count for product #${input.productServiceId} on ${input.countedOn}. No journal entry was posted.`},
					${before ? JSON.stringify(before) : null}::jsonb, ${JSON.stringify(saved)}::jsonb)
			`)
			return saved
		})
		if (!record)
			return Response.json(
				{
					message:
						"Product not found in your company. Services and fees cannot have inventory counts.",
				},
				{ status: 404 }
			)
		return Response.json({ ok: true, record }, { status: 200 })
	} catch (error) {
		if (error instanceof InventoryCountConflictError)
			return Response.json({ message: error.message }, { status: 409 })
		console.error("[inventory-count POST]", error)
		return Response.json(
			{ message: "The inventory count could not be saved. Please try again." },
			{ status: 500 }
		)
	}
}
