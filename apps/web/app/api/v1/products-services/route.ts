import { NextResponse, type NextRequest } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { getSession } from "@/services/better-auth/auth-server"

type QueryRow = Record<string, unknown>

function rows<T extends QueryRow>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

type IssuingScope = "goods_only" | "services_only" | "goods_and_services"
type ItemType = "product" | "service" | "fee"

async function getCompany(db: ReturnType<typeof createDBClient>, userId: string) {
	return (
		rows<{ id: string; issuingScope: IssuingScope }>(
			await db.execute(sql`
				SELECT c.id, c.issuing_scope AS "issuingScope"
				FROM users u
				JOIN companies c ON c.id = u.company_id
				WHERE u.id = ${userId}
				LIMIT 1
			`)
		)[0] ?? null
	)
}

const STATUS_FROM_DB: Record<string, string> = {
	active: "Active",
	draft: "Draft",
	for_review: "For Review",
	archived: "Archived",
	inactive: "Draft",
}

const STATUS_TO_DB: Record<string, string> = {
	"Active": "active",
	"Draft": "draft",
	"For Review": "for_review",
	"Archived": "archived",
}

function parseCode(display: string): string {
	return display.split(" - ")[0]?.trim() ?? display.trim()
}

function allowedTypesForScope(scope: IssuingScope): ItemType[] {
	if (scope === "goods_only") return ["product"]
	if (scope === "services_only") return ["service", "fee"]
	return ["product", "service", "fee"]
}

function displayType(type: ItemType) {
	return type.charAt(0).toUpperCase() + type.slice(1)
}

function normalizeItemType(value: unknown): ItemType | null {
	const type = String(value ?? "Product")
		.trim()
		.toLowerCase()
	if (type === "product" || type === "service" || type === "fee") return type
	return null
}

function generateBarcode(sku: string) {
	let hash = 0
	for (const character of sku.trim().toUpperCase()) {
		hash = (hash * 31 + character.charCodeAt(0)) % 1_000_000_000_000
	}
	const body = String(hash).padStart(12, "0")
	const weightedSum = body
		.split("")
		.reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0)
	return `${body}${(10 - (weightedSum % 10)) % 10}`
}

export async function GET() {
	const session = await getSession()
	if (!session) return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		if (!company)
			return NextResponse.json({
				records: [],
				accounts: [],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service", "Fee"],
			})

		const [itemRows, taxRows, accountRows] = await Promise.all([
			db.execute(sql`
				SELECT
					p.id,
					p.sku,
					p.barcode,
					p.name,
					p.description,
					p.type::text,
					p.unit,
					p.unit_price        AS "unitPrice",
					p.cost,
					p.discountable,
					p.notes,
					p.status::text,
					CONCAT(t.code, ' - ', t.name)                        AS "taxCode",
					CONCAT(sa.account_code, ' - ', sa.account_name)      AS "salesAccount",
					CONCAT(ia.account_code, ' - ', ia.account_name)      AS "inventoryAccount",
					CONCAT(ca.account_code, ' - ', ca.account_name)      AS "cogsAccount"
				FROM products_services p
				LEFT JOIN tax_configurations t ON t.id = p.tax_config_id
				LEFT JOIN chart_of_accounts sa  ON sa.id = p.sales_account_id
				LEFT JOIN chart_of_accounts ia  ON ia.id = p.inventory_account_id
				LEFT JOIN chart_of_accounts ca  ON ca.id = p.cogs_account_id
				WHERE p.company_id = ${company.id}
				ORDER BY p.created_at ASC
			`),
			db.execute(sql`
				SELECT id, code, name, tax_type AS "taxType", rate
				FROM tax_configurations
				WHERE company_id = ${company.id} AND is_active = true
				ORDER BY code ASC
			`),
			db.execute(sql`
				SELECT CONCAT(account_code, ' - ', account_name) AS display
				FROM chart_of_accounts
				WHERE company_id = ${company.id} AND is_active = true AND is_posting_account = true
				ORDER BY account_code ASC
			`),
		])

		const records = rows<{
			id: number
			sku: string
			barcode: string
			name: string
			description: string
			type: string
			unit: string
			unitPrice: string
			cost: string
			discountable: boolean
			notes: string | null
			status: string
			taxCode: string | null
			salesAccount: string | null
			inventoryAccount: string | null
			cogsAccount: string | null
		}>(itemRows).map((row, index) => ({
			id: String(row.id),
			referenceNo: `PS-2026-${String(index + 1).padStart(4, "0")}`,
			status: STATUS_FROM_DB[row.status] ?? "Draft",
			taxCode: row.taxCode ?? "",
			sku: row.sku,
			barcode: row.barcode,
			name: row.name,
			description: row.description,
			type: displayType(row.type as ItemType),
			unit: row.unit,
			unitPrice: row.unitPrice,
			cost: row.cost,
			discountable: row.discountable ? "Yes" : "No",
			notes: row.notes ?? "",
			salesAccount: row.salesAccount ?? "",
			inventoryAccount: row.inventoryAccount ?? "",
			cogsAccount: row.cogsAccount ?? "",
		}))

		const accounts = rows<{ display: string }>(accountRows).map(r => r.display)
		const taxOptions = rows<{
			id: number
			code: string
			name: string
			taxType: string
			rate: string
		}>(taxRows).map(row => ({
			id: String(row.id),
			code: String(row.code),
			name: String(row.name),
			taxType: String(row.taxType),
			rate: String(row.rate),
		}))

		return NextResponse.json({
			records,
			taxOptions,
			accounts,
			issuingScope: company.issuingScope,
			allowedItemTypes: allowedTypesForScope(company.issuingScope).map(displayType),
		})
	} catch (error) {
		console.error("[products-services GET]", error)
		return NextResponse.json({
			records: [],
			accounts: [],
			issuingScope: "goods_and_services",
			allowedItemTypes: ["Product", "Service", "Fee"],
			message: "Products and services could not be loaded from the database.",
		})
	}
}

export async function POST(request: NextRequest) {
	const session = await getSession()
	if (!session) return NextResponse.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		if (!company)
			return NextResponse.json({ message: "No company found for user." }, { status: 409 })

		const body = (await request.json()) as Record<string, unknown>
		const id = body.id as string | undefined
		const mode = body.mode as string | undefined
		const now = new Date()
		const status = STATUS_TO_DB[String(body.status ?? "Draft")] ?? "draft"
		const itemType = normalizeItemType(body.type)
		if (!itemType) {
			return NextResponse.json({ message: "Invalid product/service type." }, { status: 400 })
		}
		const sku = String(body.sku ?? "").trim()
		if (itemType === "product" && !sku) {
			return NextResponse.json({ message: "SKU is required for Products." }, { status: 400 })
		}
		const barcode = itemType === "product" ? generateBarcode(sku) : ""
		const discountable = String(body.discountable ?? "Yes") === "Yes"
		const isActive = status === "active"
		const allowedTypes = allowedTypesForScope(company.issuingScope)
		if (isActive && !allowedTypes.includes(itemType)) {
			return NextResponse.json(
				{
					message: `${displayType(itemType)} items cannot be active for this company issuing scope.`,
				},
				{ status: 409 }
			)
		}

		const salesCode = parseCode(String(body.salesAccount ?? ""))
		const inventoryCode = parseCode(String(body.inventoryAccount ?? ""))
		const cogsCode = parseCode(String(body.cogsAccount ?? ""))

		const salesAccount = salesCode
			? rows<{ id: number }>(
					await db.execute(sql`
						SELECT id FROM chart_of_accounts
						WHERE company_id = ${company.id}
							AND account_code = ${salesCode}
							AND is_active = true
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (isActive && !salesAccount?.id)
			return NextResponse.json(
				{
					message: salesCode
						? `Active sales account "${salesCode}" not found in Chart of Accounts.`
						: "Sales account is required before an item can be active.",
				},
				{ status: 409 }
			)

		const inventoryAccount = inventoryCode
			? rows<{ id: number }>(
					await db.execute(sql`
						SELECT id FROM chart_of_accounts
						WHERE company_id = ${company.id}
							AND account_code = ${inventoryCode}
							AND is_active = true
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (isActive && itemType === "product" && !inventoryAccount?.id)
			return NextResponse.json(
				{
					message: inventoryCode
						? `Active inventory account "${inventoryCode}" not found in Chart of Accounts.`
						: "Inventory account is required before a Product can be active.",
				},
				{ status: 409 }
			)

		const cogsAccount = cogsCode
			? rows<{ id: number }>(
					await db.execute(sql`
						SELECT id FROM chart_of_accounts
						WHERE company_id = ${company.id}
							AND account_code = ${cogsCode}
							AND is_active = true
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (isActive && itemType === "product" && !cogsAccount?.id)
			return NextResponse.json(
				{
					message: cogsCode
						? `Active COGS account "${cogsCode}" not found in Chart of Accounts.`
						: "COGS account is required before a Product can be active.",
				},
				{ status: 409 }
			)

		// Tax treatment is selected on the invoice, not on the reusable catalog item.
		const taxConfigId = null
		const salesAccountId = salesAccount?.id ?? null
		const inventoryAccountId = itemType === "product" ? (inventoryAccount?.id ?? null) : null
		const cogsAccountId = itemType === "product" ? (cogsAccount?.id ?? null) : null
		const unitPrice = String(body.unitPrice ?? "0")
		const cost = String(body.cost ?? "0")
		const unit = String(body.unit ?? "").trim() || "each"

		if (mode === "edit" && id) {
			await db.execute(sql`
				UPDATE products_services
				SET
					sku                 = ${sku},
					barcode             = ${barcode},
					name                = ${String(body.name ?? "")},
					description         = ${String(body.description ?? "")},
					type                = ${itemType}::product_type,
					unit                = ${unit},
					unit_price          = ${unitPrice},
					cost                = ${cost},
					tax_config_id       = ${taxConfigId},
					sales_account_id    = ${salesAccountId},
					inventory_account_id = ${inventoryAccountId},
					cogs_account_id     = ${cogsAccountId},
					discountable        = ${discountable},
					notes               = ${body.notes ? String(body.notes) : null},
					status              = ${status}::product_status,
					updated_at          = ${now}
				WHERE id = ${Number(id)} AND company_id = ${company.id}
			`)
		} else {
			await db.execute(sql`
				INSERT INTO products_services (
					company_id, sku, barcode, name, description, type,
					unit, unit_price, cost,
					tax_config_id, sales_account_id, inventory_account_id, cogs_account_id,
					discountable, notes, status, created_at, updated_at
				)
				VALUES (
					${company.id},
					${sku},
					${barcode},
					${String(body.name ?? "")},
					${String(body.description ?? "")},
					${itemType}::product_type,
					${unit},
					${unitPrice},
					${cost},
					${taxConfigId},
					${salesAccountId},
					${inventoryAccountId},
					${cogsAccountId},
					${discountable},
					${body.notes ? String(body.notes) : null},
					${status}::product_status,
					${now},
					${now}
				)
			`)
		}

		return NextResponse.json({ ok: true })
	} catch (error) {
		const msg = error instanceof Error ? error.message : ""
		if (msg.includes("duplicate key") || msg.includes("unique constraint")) {
			return NextResponse.json(
				{ message: "SKU already exists for this company. Use a different SKU." },
				{ status: 409 }
			)
		}
		return NextResponse.json({ message: msg || "Unable to save item." }, { status: 500 })
	}
}
