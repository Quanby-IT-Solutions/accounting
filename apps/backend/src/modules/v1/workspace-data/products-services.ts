import { sql } from "drizzle-orm"
import { z } from "zod"

import {
	productServiceSaveIssue,
	ProductServiceSaveSchema,
} from "@repo/contracts/src/product-service-dto"
import {
	STATUTORY_CATEGORY_CODES,
	type StatutoryDiscountClassification,
} from "@repo/contracts/statutory-benefits"
import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import { workspaceCompanySql } from "@/common/security/workspace-sql"
import { loadRbeTaxRegime } from "@/common/tax/rbe-tax-regime"

import type { DataSession } from "./types"

type QueryRow = Record<string, unknown>

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

async function foodColumnReady(db: ReturnType<typeof createDBClient>) {
	return (
		rowsOf(
			await db.execute(sql`
				SELECT 1 AS ok
				FROM information_schema.columns
				WHERE table_schema = current_schema()
					AND table_name = 'products_services'
					AND column_name = 'is_food'
			`)
		).length > 0
	)
}

const PositiveUnitSchema = z
	.string()
	.trim()
	.regex(/^\d+(?:\.\d{1,6})?$/)
	.refine(
		value => Number.isFinite(Number(value)) && Number(value) > 0,
		"Enter a positive quantity per catalog unit."
	)
const ClassificationInputSchema = z
	.object({
		categoryCodes: z.array(z.enum(STATUTORY_CATEGORY_CODES)).max(STATUTORY_CATEGORY_CODES.length),
		evidence: z.string().trim().min(1).max(2000),
		lpgUnitKg: PositiveUnitSchema.optional(),
		keroseneUnitLitres: PositiveUnitSchema.optional(),
	})
	.strict()
	.superRefine((value, ctx) => {
		if (new Set(value.categoryCodes).size !== value.categoryCodes.length)
			ctx.addIssue({
				code: "custom",
				path: ["categoryCodes"],
				message: "Select each category once.",
			})
		if (value.categoryCodes.includes("bnpc_lpg_5") && !value.lpgUnitKg)
			ctx.addIssue({
				code: "custom",
				path: ["lpgUnitKg"],
				message: "Record LPG kilograms per catalog unit.",
			})
		if (value.categoryCodes.includes("bnpc_kerosene_5") && !value.keroseneUnitLitres)
			ctx.addIssue({
				code: "custom",
				path: ["keroseneUnitLitres"],
				message: "Record kerosene litres per catalog unit.",
			})
	})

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
				JOIN companies c ON c.id = ${workspaceCompanySql(userId)}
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

export async function GET(session: DataSession, includeRbeTaxRegime = false): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		if (!company)
			return Response.json({
				records: [],
				accounts: [],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service", "Fee"],
			})

		const foodReady = await foodColumnReady(db)
		const [itemRows, taxRows, accountRows, rbeTaxRegime] = await Promise.all([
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
					${foodReady ? sql`p.is_food AS "isFood",` : sql``}
					p.statutory_discount_classification AS "statutoryDiscountClassification",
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
				SELECT id, code, name, tax_type AS "taxType", rate, is_default AS "isDefault"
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
			includeRbeTaxRegime ? loadRbeTaxRegime(db, company.id) : undefined,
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
			isFood?: boolean | null
			statutoryDiscountClassification: StatutoryDiscountClassification | null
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
			isFood: row.isFood ? "Yes" : "No",
			statutoryDiscountClassification: row.statutoryDiscountClassification ?? null,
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
			isDefault?: boolean
		}>(taxRows).map(row => ({
			id: String(row.id),
			code: String(row.code),
			name: String(row.name),
			taxType: String(row.taxType),
			rate: String(row.rate),
			isDefault: row.isDefault === true,
		}))

		return Response.json({
			records,
			taxOptions,
			...(includeRbeTaxRegime && { rbeTaxRegime }),
			accounts,
			issuingScope: company.issuingScope,
			allowedItemTypes: allowedTypesForScope(company.issuingScope).map(displayType),
			statutoryCategoryCodes: STATUTORY_CATEGORY_CODES,
		})
	} catch (error) {
		console.error("[products-services GET]", error)
		return Response.json(
			{
				records: [],
				accounts: [],
				issuingScope: "goods_and_services",
				allowedItemTypes: ["Product", "Service", "Fee"],
				message: "Products and services could not be loaded from the database.",
			},
			{ status: 500 }
		)
	}
}

export async function POST(session: DataSession, request: Request): Promise<Response> {
	if (!session) return Response.json({ message: "Authentication required." }, { status: 401 })

	try {
		const db = createDBClient()
		const company = await getCompany(db, session.user.id)
		if (!company) return Response.json({ message: "No company found for user." }, { status: 409 })

		const raw = (await request.json().catch(() => null)) as unknown
		const body = (
			raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {}
		) as Record<string, unknown>
		const hasSalesAccount = Object.prototype.hasOwnProperty.call(body, "salesAccount")
		const hasInventoryAccount = Object.prototype.hasOwnProperty.call(body, "inventoryAccount")
		const hasCogsAccount = Object.prototype.hasOwnProperty.call(body, "cogsAccount")
		const id = body.id === null || body.id === undefined ? undefined : String(body.id)
		const mode = body.mode as string | undefined
		if (mode === "edit" && (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0)) {
			return Response.json(
				{ message: "A valid record ID is required for editing." },
				{ status: 400 }
			)
		}
		// SET-8: the published DTO (`@repo/contracts` product-service-dto). The
		// web form's rules now also fail here; today's web bodies still parse.
		const parsed = ProductServiceSaveSchema.safeParse(body)
		if (!parsed.success)
			return Response.json(productServiceSaveIssue(parsed.error), { status: 400 })
		const draft = parsed.data
		const quickCreate = draft.quickCreate && mode !== "edit"
		const hasClassification = Object.prototype.hasOwnProperty.call(
			body,
			"statutoryDiscountClassification"
		)
		let classification: StatutoryDiscountClassification | null = null
		if (hasClassification && body.statutoryDiscountClassification !== null) {
			if (quickCreate)
				return Response.json(
					{
						message:
							"Review statutory classifications in the product catalog before applying a benefit.",
						field: "statutoryDiscountClassification",
					},
					{ status: 400 }
				)
			// Eligibility is the reviewer's evidence and categories only; nothing
			// is inferred from the item's name (SET-8 AC2).
			const reviewed = ClassificationInputSchema.safeParse(body.statutoryDiscountClassification)
			if (!reviewed.success)
				return Response.json(
					{
						message: reviewed.error.issues.map(issue => issue.message).join(" "),
						field: "statutoryDiscountClassification",
					},
					{ status: 400 }
				)
			classification = {
				...reviewed.data,
				version: 1,
				reviewedById: session.user.id,
				reviewedAt: new Date().toISOString(),
			}
		}
		const name = draft.name
		const description = quickCreate ? draft.description || name : draft.description
		const now = new Date()
		const status = quickCreate ? "active" : STATUS_TO_DB[draft.status]!
		const itemType = normalizeItemType(draft.type)!
		let sku = draft.sku
		if (!sku) {
			const existing =
				mode === "edit" && id
					? rows<{ sku: string }>(
							await db.execute(sql`
					SELECT sku FROM products_services WHERE id = ${Number(id)} AND company_id = ${company.id}
				`)
						)[0]
					: undefined
			sku = existing?.sku || `${itemType.toUpperCase()}-${crypto.randomUUID()}`
		}
		const barcode = itemType === "product" ? generateBarcode(sku) : ""
		const discountable = quickCreate ? false : draft.discountable === "Yes"
		const isFood = draft.isFood === "Yes"
		const foodReady = await foodColumnReady(db)
		if (isFood && !foodReady) {
			return Response.json(
				{
					message:
						"Food items need a database update before they can be saved. Existing items stay unchanged.",
				},
				{ status: 400 }
			)
		}
		const isActive = status === "active"
		const allowedTypes = allowedTypesForScope(company.issuingScope)
		if (isActive && !allowedTypes.includes(itemType)) {
			return Response.json(
				{
					message: `${displayType(itemType)} items cannot be active for this company issuing scope.`,
				},
				{ status: 409 }
			)
		}

		if (quickCreate) {
			const candidates = rows<{ id: number; accountCode: string }>(
				await db.execute(sql`
				SELECT id, account_code AS "accountCode" FROM chart_of_accounts
				WHERE company_id = ${company.id} AND is_active = true AND is_posting_account = true
				AND account_type = 'income'
				ORDER BY account_code
			`)
			)
			const preferredCode = itemType === "product" ? "4000" : "4010"
			const preferred = candidates.find(account => account.accountCode === preferredCode)
			body.salesAccount =
				(preferred ?? (candidates.length === 1 ? candidates[0] : undefined))?.accountCode ?? ""
			body.inventoryAccount = ""
			body.cogsAccount = ""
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
							AND (${!isActive} OR is_active = true)
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (salesCode && !salesAccount?.id)
			return Response.json(
				{
					message: `A valid ${isActive ? "active " : ""}sales posting account "${salesCode}" was not found in Chart of Accounts.`,
				},
				{ status: 409 }
			)

		const inventoryAccount = inventoryCode
			? rows<{ id: number }>(
					await db.execute(sql`
						SELECT id FROM chart_of_accounts
						WHERE company_id = ${company.id}
							AND account_code = ${inventoryCode}
							AND (${!isActive} OR is_active = true)
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (itemType === "product" && inventoryCode && !inventoryAccount?.id)
			return Response.json(
				{
					message: `A valid ${isActive ? "active " : ""}inventory posting account "${inventoryCode}" was not found in Chart of Accounts.`,
				},
				{ status: 409 }
			)

		const cogsAccount = cogsCode
			? rows<{ id: number }>(
					await db.execute(sql`
						SELECT id FROM chart_of_accounts
						WHERE company_id = ${company.id}
							AND account_code = ${cogsCode}
							AND (${!isActive} OR is_active = true)
							AND is_posting_account = true
						LIMIT 1
					`)
				)[0]
			: null
		if (itemType === "product" && cogsCode && !cogsAccount?.id)
			return Response.json(
				{
					message: `A valid ${isActive ? "active " : ""}COGS posting account "${cogsCode}" was not found in Chart of Accounts.`,
				},
				{ status: 409 }
			)

		// A catalog item has a tax treatment only when one is sent (the invoice
		// editor's inline item, R2-F5); an edit that sends none keeps the saved one.
		const hasTaxConfig = draft.taxConfigId !== null && draft.taxConfigId !== undefined
		const taxConfigId = hasTaxConfig ? Number(draft.taxConfigId) : null
		if (hasTaxConfig) {
			const [tax] = rows<{ taxType: string; rate: string; regime: string | null }>(
				await db.execute(sql`
					SELECT t.tax_type::text AS "taxType", t.rate, c.business_tax_regime AS regime
					FROM tax_configurations t
					JOIN companies c ON c.id = t.company_id
					WHERE t.id = ${taxConfigId} AND t.company_id = ${company.id} AND t.is_active = true
					LIMIT 1
				`)
			)
			if (!tax)
				return Response.json(
					{ message: "Choose an active tax treatment of your company.", field: "taxConfigId" },
					{ status: 400 }
				)
			if (
				tax.regime === "non_vat" &&
				(!["non_vat", "vat_exempt", "out_of_scope"].includes(tax.taxType) || Number(tax.rate) !== 0)
			)
				return Response.json(
					{
						message: "Choose a Non-VAT, exempt, or out-of-scope tax treatment.",
						field: "taxConfigId",
					},
					{ status: 400 }
				)
		}
		const salesAccountId = salesAccount?.id ?? null
		const inventoryAccountId = itemType === "product" ? (inventoryAccount?.id ?? null) : null
		const cogsAccountId = itemType === "product" ? (cogsAccount?.id ?? null) : null
		const unitPrice = draft.unitPrice
		const cost = quickCreate ? "0" : draft.cost
		const unit = draft.unit

		let savedId: number | undefined
		if (mode === "edit" && id) {
			const updated = await db.execute(sql`
				UPDATE products_services
				SET
					sku                 = ${sku},
					barcode             = ${barcode},
					name                = ${name},
					description         = ${description},
					type                = ${itemType}::product_type,
					unit                = ${unit},
					unit_price          = ${unitPrice},
					cost                = ${cost},
					tax_config_id       = CASE WHEN ${hasTaxConfig} THEN ${taxConfigId} ELSE tax_config_id END,
					sales_account_id    = CASE WHEN ${hasSalesAccount} THEN ${salesAccountId} ELSE sales_account_id END,
					inventory_account_id = CASE WHEN ${hasInventoryAccount} THEN ${inventoryAccountId} ELSE inventory_account_id END,
					cogs_account_id     = CASE WHEN ${hasCogsAccount} THEN ${cogsAccountId} ELSE cogs_account_id END,
					discountable        = ${discountable},
					statutory_discount_classification = CASE WHEN ${hasClassification} THEN ${classification === null ? null : JSON.stringify(classification)}::jsonb ELSE statutory_discount_classification END,
					notes               = ${draft.notes || null},
					status              = ${status}::product_status,
					updated_at          = ${now}
				WHERE id = ${Number(id)} AND company_id = ${company.id}
				RETURNING id
			`)
			if (rows(updated).length === 0) {
				return Response.json({ message: "Record not found in your company." }, { status: 404 })
			}
			savedId = Number(rows(updated)[0]?.id)
		} else {
			const inserted = await db.execute(sql`
				INSERT INTO products_services (
					company_id, sku, barcode, name, description, type,
					unit, unit_price, cost,
					tax_config_id, sales_account_id, inventory_account_id, cogs_account_id,
					discountable, statutory_discount_classification, notes, status, created_at, updated_at
				)
				VALUES (
					${company.id},
					${sku},
					${barcode},
					${name},
					${description},
					${itemType}::product_type,
					${unit},
					${unitPrice},
					${cost},
					${taxConfigId},
					${salesAccountId},
					${inventoryAccountId},
					${cogsAccountId},
					${discountable},
					${classification === null ? null : JSON.stringify(classification)}::jsonb,
					${draft.notes || null},
					${status}::product_status,
					${now},
					${now}
				)
				RETURNING id
			`)
			savedId = Number(rows(inserted)[0]?.id)
		}

		if (savedId && foodReady) {
			await db.execute(sql`
				UPDATE products_services
				SET is_food = ${isFood}
				WHERE id = ${savedId} AND company_id = ${company.id}
			`)
		}

		if (savedId) {
			const actor = getWorkspaceActor(session.user.id)
			await recordWorkspaceAudit(db, {
				companyId: company.id,
				userId: session.user.id,
				userName: actor?.name ?? null,
				actorRole: actor?.role ?? null,
				action: mode === "edit" ? "update" : "create",
				module: "products-services",
				entityName: "product_service",
				entityId: String(savedId),
				activity: `${mode === "edit" ? "Edited" : "Created"} ${itemType} ${name || sku}`,
				reference: sku || null,
				newValues: {
					sku,
					name,
					type: itemType,
					status,
					unitPrice,
				},
			})
		}

		return Response.json({ ok: true, id: savedId })
	} catch (error) {
		const cause = error instanceof Error && error.cause ? error.cause : error
		if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") {
			return Response.json(
				{ message: "SKU already exists for this company. Use a different SKU.", field: "sku" },
				{ status: 409 }
			)
		}
		console.error("[products-services POST]", error)
		return Response.json({ message: "Unable to save item. Please try again." }, { status: 500 })
	}
}
