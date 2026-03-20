import { Injectable } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	gamActivityLogs,
	gamPageCollections,
	items,
	ppelcEntries,
	ppelcReports,
	propertyCardEntries,
	propertyCards,
	spcEntries,
	spcReports,
	splcEntries,
	splcReports,
	stockCards,
} from "@repo/db/schema"

type InventoryCategory = "Supplies/Materials" | "Semi-Expendable" | "PPE"

type InventoryItemPayload = {
	itemCode: string
	description: string
	category: InventoryCategory
	uom: string
	fundCluster: string
	officeWarehouse: string
	unitCost: number
	quantity: number
	accountableOfficer?: string
	propertyDocRef?: string
	createdAt?: string
}

type GamRowPayload = {
	id: string
	values: Record<string, string>
	status: string
	updatedAt: string
	updatedBy: string
	tableRows?: Record<string, string>[]
}

const SUPPLY_ITEMS_COLLECTION_KEY = "items-v3"
const REPORTS_ROWS_COLLECTION_KEY = "rows"
const REPORTS_STOCK_CARD_MODULE_KEY = "reports-stock-card"

function toStringSafe(value: unknown): string {
	return typeof value === "string" ? value.trim() : ""
}

function toNumberSafe(value: unknown): number {
	const numeric = typeof value === "number" ? value : Number(value)
	if (!Number.isFinite(numeric)) return 0
	return numeric
}

function normalizeCategory(rawCategory: string): InventoryCategory | null {
	const normalized = rawCategory.trim().toLowerCase()
	if (normalized.includes("supplies")) return "Supplies/Materials"
	if (normalized.includes("semi")) return "Semi-Expendable"
	if (normalized.includes("ppe")) return "PPE"
	return null
}

function toPositiveNumber(value: number): number {
	return value > 0 ? value : 0
}

function toMoney(value: number): string {
	return toPositiveNumber(value).toFixed(2)
}

function parseDateOrNow(value: string | undefined, fallback: Date): Date {
	if (!value) return fallback
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return fallback
	return parsed
}

function buildAutoDocNo(prefix: string, itemCode: string): string {
	const token = itemCode
		.toUpperCase()
		.replace(/[^A-Z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
	return `${prefix}-${token || "ITEM"}`
}

function extractInventoryItems(payload: unknown): InventoryItemPayload[] {
	if (!Array.isArray(payload)) return []

	const result: InventoryItemPayload[] = []
	for (const raw of payload) {
		if (!raw || typeof raw !== "object") continue
		const record = raw as Record<string, unknown>
		const itemCode = toStringSafe(record.itemCode).toUpperCase()
		const description = toStringSafe(record.description)
		const category = normalizeCategory(toStringSafe(record.category))
		if (!itemCode || !description || !category) continue

		result.push({
			itemCode,
			description,
			category,
			uom: toStringSafe(record.uom),
			fundCluster: toStringSafe(record.fundCluster),
			officeWarehouse: toStringSafe(record.officeWarehouse),
			unitCost: toPositiveNumber(toNumberSafe(record.unitCost)),
			quantity: toPositiveNumber(toNumberSafe(record.quantity)),
			accountableOfficer: toStringSafe(record.accountableOfficer) || undefined,
			propertyDocRef: toStringSafe(record.propertyDocRef) || undefined,
			createdAt: toStringSafe(record.createdAt) || undefined,
		})
	}
	return result
}

function extractGamRows(payload: unknown): GamRowPayload[] {
	if (!Array.isArray(payload)) return []
	const rows: GamRowPayload[] = []
	for (const raw of payload) {
		if (!raw || typeof raw !== "object") continue
		const record = raw as Record<string, unknown>
		const id = toStringSafe(record.id)
		const values = record.values
		if (!id || !values || typeof values !== "object") continue
		rows.push({
			id,
			values: values as Record<string, string>,
			status: toStringSafe(record.status) || "Draft",
			updatedAt: toStringSafe(record.updatedAt) || new Date().toISOString(),
			updatedBy: toStringSafe(record.updatedBy) || "system.auto",
			tableRows: Array.isArray(record.tableRows)
				? (record.tableRows as Record<string, string>[])
				: [],
		})
	}
	return rows
}

@Injectable()
export class SupplyInventoryItemPageService {
	private readonly db = createDBClient()
	private readonly moduleKey = "supply-inventory-item"

	async listCollections() {
		return this.db
			.select({ collectionKey: gamPageCollections.collectionKey, updatedAt: gamPageCollections.updatedAt })
			.from(gamPageCollections)
			.where(eq(gamPageCollections.moduleKey, this.moduleKey))
			.orderBy(desc(gamPageCollections.updatedAt))
	}

	async getCollection(collectionKey = "rows") {
		const [row] = await this.db
			.select({ payload: gamPageCollections.payload, updatedAt: gamPageCollections.updatedAt, updatedBy: gamPageCollections.updatedBy })
			.from(gamPageCollections)
			.where(and(eq(gamPageCollections.moduleKey, this.moduleKey), eq(gamPageCollections.collectionKey, collectionKey)))
			.limit(1)

		if (!row) return { found: false, payload: null }
		return { found: true, payload: row.payload, updatedAt: row.updatedAt, updatedBy: row.updatedBy }
	}

	async upsertCollection(params: {
		collectionKey?: string
		payload: unknown
		action?: string
		description?: string
		actorId?: string | null
	}) {
		const now = new Date()
		const collectionKey = params.collectionKey ?? "rows"
		const action = params.action?.trim().slice(0, 80) || "upsert"
		const description = params.description?.slice(0, 500)
		await this.db
			.insert(gamPageCollections)
			.values({
				moduleKey: this.moduleKey,
				collectionKey,
				payload: params.payload,
				updatedBy: params.actorId ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: {
					payload: params.payload,
					updatedBy: params.actorId ?? null,
					updatedAt: now,
				},
			})

		await this.db.insert(gamActivityLogs).values({
			moduleKey: this.moduleKey,
			collectionKey,
			action,
			description,
			actorId: params.actorId ?? null,
			metadata: { moduleKey: this.moduleKey, collectionKey, updatedAt: now.toISOString() },
			createdAt: now,
		})

		if (collectionKey === SUPPLY_ITEMS_COLLECTION_KEY) {
			await this.syncAutoReportRecords({
				nextPayload: params.payload,
				actorId: params.actorId ?? null,
				now,
			})
		}

		return { ok: true }
	}

	async deleteCollection(params?: {
		collectionKey?: string
		action?: string
		description?: string
		actorId?: string | null
	}) {
		const now = new Date()
		const collectionKey = params?.collectionKey ?? "rows"
		const action = params?.action?.trim().slice(0, 80) || "delete"
		const description = params?.description?.slice(0, 500)

		await this.db
			.delete(gamPageCollections)
			.where(and(eq(gamPageCollections.moduleKey, this.moduleKey), eq(gamPageCollections.collectionKey, collectionKey)))

		await this.db.insert(gamActivityLogs).values({
			moduleKey: this.moduleKey,
			collectionKey,
			action,
			description,
			actorId: params?.actorId ?? null,
			metadata: { moduleKey: this.moduleKey, collectionKey, updatedAt: now.toISOString() },
			createdAt: now,
		})

		return { ok: true }
	}

	private async syncAutoReportRecords(params: {
		nextPayload: unknown
		actorId: string | null
		now: Date
	}) {
		const nextItems = extractInventoryItems(params.nextPayload)

		if (nextItems.length === 0) return
		const itemCodes = Array.from(new Set(nextItems.map(item => item.itemCode).filter(Boolean)))
		const itemRows =
			itemCodes.length > 0
				? await this.db
						.select({ id: items.id, stockNo: items.stockNo })
						.from(items)
						.where(inArray(items.stockNo, itemCodes))
				: []
		const inventoryItemIdByCode = new Map(itemRows.map(row => [row.stockNo.toUpperCase(), row.id]))

		await this.syncStockCardPageRows({
			items: nextItems.filter(item => item.category === "Supplies/Materials"),
			actorId: params.actorId,
			now: params.now,
		})

		for (const item of nextItems) {
			const inventoryItemId = inventoryItemIdByCode.get(item.itemCode) ?? null
			if (item.category === "Supplies/Materials") {
				await this.ensureStockCardRecord(item, inventoryItemId, params.actorId, params.now)
				continue
			}

			if (item.category === "Semi-Expendable") {
				await this.ensureSpcReport(item, inventoryItemId, params.actorId, params.now)
				await this.ensureSplcReport(item, inventoryItemId, params.actorId, params.now)
				continue
			}

			if (item.category === "PPE") {
				await this.ensurePropertyCardReport(item, inventoryItemId, params.actorId, params.now)
				await this.ensurePpelcReport(item, inventoryItemId, params.actorId, params.now)
			}
		}
	}

	private async syncStockCardPageRows(params: {
		items: InventoryItemPayload[]
		actorId: string | null
		now: Date
	}) {
		if (params.items.length === 0) return

		const [existingRowsCollection] = await this.db
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, REPORTS_STOCK_CARD_MODULE_KEY),
					eq(gamPageCollections.collectionKey, REPORTS_ROWS_COLLECTION_KEY)
				)
			)
			.limit(1)

		const rows = extractGamRows(existingRowsCollection?.payload)
		const existingCodes = new Set(
			rows.map(row => toStringSafe(row.values.itemCode).toUpperCase()).filter(Boolean)
		)
		const createdRows: GamRowPayload[] = []

		for (const item of params.items) {
			if (existingCodes.has(item.itemCode)) continue
			const transactionDate = parseDateOrNow(item.createdAt, params.now).toISOString().slice(0, 10)
			createdRows.push({
				id: buildAutoDocNo("AUTO-SC", item.itemCode),
				values: {
					itemCode: item.itemCode,
					itemName: item.description,
					warehouse: item.officeWarehouse || "Main Warehouse",
					receiptQty: String(item.quantity),
					issueQty: "0",
					balanceQty: String(item.quantity),
					referenceDoc: item.propertyDocRef || "AUTO-INVENTORY-REG",
					transactionDate,
				},
				status: "Draft",
				updatedAt: params.now.toISOString(),
				updatedBy: "system.auto",
				tableRows: [],
			})
		}

		if (createdRows.length === 0) return

		const nextRows = [...createdRows, ...rows]

		await this.db
			.insert(gamPageCollections)
			.values({
				moduleKey: REPORTS_STOCK_CARD_MODULE_KEY,
				collectionKey: REPORTS_ROWS_COLLECTION_KEY,
				payload: nextRows,
				updatedBy: params.actorId,
				createdAt: params.now,
				updatedAt: params.now,
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: {
					payload: nextRows,
					updatedBy: params.actorId,
					updatedAt: params.now,
				},
			})

		await this.db.insert(gamActivityLogs).values({
			moduleKey: REPORTS_STOCK_CARD_MODULE_KEY,
			collectionKey: REPORTS_ROWS_COLLECTION_KEY,
			action: "auto-sync",
			description: `Auto-generated ${createdRows.length} stock card report row(s) from inventory registration.`,
			actorId: params.actorId,
			metadata: {
				moduleKey: REPORTS_STOCK_CARD_MODULE_KEY,
				collectionKey: REPORTS_ROWS_COLLECTION_KEY,
				count: createdRows.length,
				sourceModule: this.moduleKey,
				sourceCollection: SUPPLY_ITEMS_COLLECTION_KEY,
			},
			createdAt: params.now,
		})
	}

	private async ensureStockCardRecord(
		item: InventoryItemPayload,
		inventoryItemId: number | null,
		actorId: string | null,
		now: Date
	) {
		const stockCardNo = buildAutoDocNo("AUTO-SC", item.itemCode)
		const [existing] = await this.db
			.select({ id: stockCards.id, inventoryItemId: stockCards.inventoryItemId })
			.from(stockCards)
			.where(eq(stockCards.stockCardNo, stockCardNo))
			.limit(1)
		if (existing) {
			if (!existing.inventoryItemId && inventoryItemId) {
				await this.db
					.update(stockCards)
					.set({ inventoryItemId, updatedAt: now })
					.where(eq(stockCards.id, existing.id))
			}
			return
		}

		const transactionDate = parseDateOrNow(item.createdAt, now)
		await this.db.insert(stockCards).values({
			stockCardNo,
			inventoryItemId,
			itemCode: item.itemCode,
			itemName: item.description,
			warehouse: item.officeWarehouse || "Main Warehouse",
			receiptQty: toMoney(item.quantity),
			issueQty: "0",
			balanceQty: toMoney(item.quantity),
			referenceDoc: item.propertyDocRef || "AUTO-INVENTORY-REG",
			transactionDate,
			status: "Draft",
			createdById: actorId,
			createdAt: now,
			updatedAt: now,
		})
	}

	private async ensureSpcReport(
		item: InventoryItemPayload,
		inventoryItemId: number | null,
		actorId: string | null,
		now: Date
	) {
		const spcNo = buildAutoDocNo("AUTO-SPC", item.itemCode)
		const [existing] = await this.db
			.select({ id: spcReports.id, inventoryItemId: spcReports.inventoryItemId })
			.from(spcReports)
			.where(eq(spcReports.spcNo, spcNo))
			.limit(1)
		const createdAt = parseDateOrNow(item.createdAt, now)
		const qtyText = toMoney(item.quantity)
		const unitCostText = toMoney(item.unitCost)
		const totalText = toMoney(item.quantity * item.unitCost)

		let reportId = existing?.id ?? null
		if (existing && !existing.inventoryItemId && inventoryItemId) {
			await this.db
				.update(spcReports)
				.set({ inventoryItemId, updatedAt: now })
				.where(eq(spcReports.id, existing.id))
		}
		if (!reportId) {
			const [created] = await this.db
				.insert(spcReports)
				.values({
					spcNo,
					inventoryItemId,
					entityName: "PCIC",
					fundCluster: item.fundCluster || "101",
					semiExpendableProperty: item.description,
					semiExpendablePropertyNumber: item.itemCode,
					itemCode: item.itemCode,
					itemName: item.description,
					description: item.description,
					warehouse: item.officeWarehouse || "Main Warehouse",
					stockNo: item.itemCode,
					unit: item.uom || "unit",
					unitCost: unitCostText,
					onHandQty: qtyText,
					status: "Draft",
					createdById: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: spcReports.id })
			reportId = created?.id ?? null
		}
		if (!reportId) return

		const [existingEntry] = await this.db
			.select({ id: spcEntries.id })
			.from(spcEntries)
			.where(and(eq(spcEntries.spcId, reportId), eq(spcEntries.lineNo, 1)))
			.limit(1)
		if (existingEntry) return

		await this.db.insert(spcEntries).values({
			spcId: reportId,
			lineNo: 1,
			entryDate: createdAt,
			reference: item.propertyDocRef || "AUTO-INVENTORY-REG",
			receiptQty: qtyText,
			receiptUnitCost: unitCostText,
			receiptTotalCost: totalText,
			itemNo: item.itemCode,
			issueTransferDisposalQty: "0",
			issueTransferDisposalOfficeOfficer: item.accountableOfficer || "Unassigned",
			balanceQty: qtyText,
			amount: totalText,
			remarks: "Auto-generated from inventory registration",
			createdAt: now,
			updatedAt: now,
		})
	}

	private async ensureSplcReport(
		item: InventoryItemPayload,
		inventoryItemId: number | null,
		actorId: string | null,
		now: Date
	) {
		const splcNo = buildAutoDocNo("AUTO-SPLC", item.itemCode)
		const [existing] = await this.db
			.select({ id: splcReports.id, inventoryItemId: splcReports.inventoryItemId })
			.from(splcReports)
			.where(eq(splcReports.splcNo, splcNo))
			.limit(1)
		const createdAt = parseDateOrNow(item.createdAt, now)
		const qtyText = toMoney(item.quantity)
		const unitCostText = toMoney(item.unitCost)
		const totalText = toMoney(item.quantity * item.unitCost)

		let reportId = existing?.id ?? null
		if (existing && !existing.inventoryItemId && inventoryItemId) {
			await this.db
				.update(splcReports)
				.set({ inventoryItemId, updatedAt: now })
				.where(eq(splcReports.id, existing.id))
		}
		if (!reportId) {
			const [created] = await this.db
				.insert(splcReports)
				.values({
					splcNo,
					inventoryItemId,
					entityName: "PCIC",
					fundCluster: item.fundCluster || "101",
					semiExpendableProperty: item.description,
					uacsObjectCode: "",
					repairHistory: "",
					propertyNo: item.itemCode,
					description: item.description,
					location: item.officeWarehouse || "Main Warehouse",
					custodian: item.accountableOfficer || "Unassigned",
					acquisitionCost: totalText,
					accumulatedDepreciation: "0",
					bookValue: totalText,
					status: "Draft",
					createdById: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: splcReports.id })
			reportId = created?.id ?? null
		}
		if (!reportId) return

		const [existingEntry] = await this.db
			.select({ id: splcEntries.id })
			.from(splcEntries)
			.where(and(eq(splcEntries.splcId, reportId), eq(splcEntries.lineNo, 1)))
			.limit(1)
		if (existingEntry) return

		await this.db.insert(splcEntries).values({
			splcId: reportId,
			lineNo: 1,
			entryDate: createdAt,
			reference: item.propertyDocRef || "AUTO-INVENTORY-REG",
			receiptQty: qtyText,
			unitCost: unitCostText,
			totalCost: totalText,
			issuesTransfersAdjustments: "",
			accumulatedImpairmentLosses: "0",
			adjustedCost: totalText,
			natureOfRepair: "",
			amount: totalText,
			createdAt: now,
			updatedAt: now,
		})
	}

	private async ensurePropertyCardReport(
		item: InventoryItemPayload,
		inventoryItemId: number | null,
		actorId: string | null,
		now: Date
	) {
		const propertyCardNo = buildAutoDocNo("AUTO-PC", item.itemCode)
		const [existing] = await this.db
			.select({ id: propertyCards.id, inventoryItemId: propertyCards.inventoryItemId })
			.from(propertyCards)
			.where(eq(propertyCards.propertyCardNo, propertyCardNo))
			.limit(1)
		const createdAt = parseDateOrNow(item.createdAt, now)
		const qtyText = toMoney(item.quantity)
		const totalText = toMoney(item.quantity * item.unitCost)

		let reportId = existing?.id ?? null
		if (existing && !existing.inventoryItemId && inventoryItemId) {
			await this.db
				.update(propertyCards)
				.set({ inventoryItemId, updatedAt: now })
				.where(eq(propertyCards.id, existing.id))
		}
		if (!reportId) {
			const [created] = await this.db
				.insert(propertyCards)
				.values({
					propertyCardNo,
					inventoryItemId,
					entityName: "PCIC",
					fundCluster: item.fundCluster || "101",
					propertyPlantEquipment: "Property, Plant and Equipment",
					propertyNumber: item.itemCode,
					propertyNo: item.itemCode,
					description: item.description,
					custodian: item.accountableOfficer || "Unassigned",
					location: item.officeWarehouse || "Main Warehouse",
					actionType: "Receipt",
					referenceDoc: item.propertyDocRef || "AUTO-INVENTORY-REG",
					actionDate: createdAt,
					status: "Draft",
					createdById: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: propertyCards.id })
			reportId = created?.id ?? null
		}
		if (!reportId) return

		const [existingEntry] = await this.db
			.select({ propertyCardId: propertyCardEntries.propertyCardId })
			.from(propertyCardEntries)
			.where(
				and(
					eq(propertyCardEntries.propertyCardId, reportId),
					eq(propertyCardEntries.lineNo, 1)
				)
			)
			.limit(1)
		if (existingEntry) return

		await this.db.insert(propertyCardEntries).values({
			propertyCardId: reportId,
			lineNo: 1,
			entryDate: createdAt,
			referenceParNo: item.propertyDocRef || "AUTO-INVENTORY-REG",
			receiptQty: qtyText,
			issueTransferDisposalQty: "0",
			issueTransferDisposalOfficeOfficer: item.accountableOfficer || "Unassigned",
			balanceQty: qtyText,
			amount: totalText,
			remarks: "Auto-generated from inventory registration",
			createdAt: now,
			updatedAt: now,
		})
	}

	private async ensurePpelcReport(
		item: InventoryItemPayload,
		inventoryItemId: number | null,
		actorId: string | null,
		now: Date
	) {
		const ppelcNo = buildAutoDocNo("AUTO-PPELC", item.itemCode)
		const [existing] = await this.db
			.select({ id: ppelcReports.id, inventoryItemId: ppelcReports.inventoryItemId })
			.from(ppelcReports)
			.where(eq(ppelcReports.ppelcNo, ppelcNo))
			.limit(1)
		const createdAt = parseDateOrNow(item.createdAt, now)
		const qtyText = toMoney(item.quantity)
		const unitCostText = toMoney(item.unitCost)
		const totalText = toMoney(item.quantity * item.unitCost)
		const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`

		let reportId = existing?.id ?? null
		if (existing && !existing.inventoryItemId && inventoryItemId) {
			await this.db
				.update(ppelcReports)
				.set({ inventoryItemId, updatedAt: now })
				.where(eq(ppelcReports.id, existing.id))
		}
		if (!reportId) {
			const [created] = await this.db
				.insert(ppelcReports)
				.values({
					ppelcNo,
					inventoryItemId,
					entityName: "PCIC",
					fundCluster: item.fundCluster || "101",
					propertyPlantEquipment: "PPE",
					description: item.description,
					objectAccountCode: item.itemCode,
					estimatedUsefulLife: "5 years",
					rateOfDepreciation: "20%",
					period,
					assetClass: "PPE",
					beginningBalance: totalText,
					additions: totalText,
					deductions: "0",
					endingBalance: totalText,
					status: "Draft",
					preparedById: actorId,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: ppelcReports.id })
			reportId = created?.id ?? null
		}
		if (!reportId) return

		const [existingEntry] = await this.db
			.select({ id: ppelcEntries.id })
			.from(ppelcEntries)
			.where(and(eq(ppelcEntries.ppelcId, reportId), eq(ppelcEntries.lineNo, 1)))
			.limit(1)
		if (existingEntry) return

		await this.db.insert(ppelcEntries).values({
			ppelcId: reportId,
			lineNo: 1,
			entryDate: createdAt,
			reference: item.propertyDocRef || "AUTO-INVENTORY-REG",
			qty: qtyText,
			receiptQty: qtyText,
			unitCost: unitCostText,
			totalCost: totalText,
			accumulatedDepreciation: "0",
			accumulatedImpairmentLosses: "0",
			adjustmentsIssuesTransfer: "",
			adjustedCost: totalText,
			repairHistory: "",
			natureOfRepair: "",
			amount: totalText,
			createdAt: now,
			updatedAt: now,
		})
	}
}
