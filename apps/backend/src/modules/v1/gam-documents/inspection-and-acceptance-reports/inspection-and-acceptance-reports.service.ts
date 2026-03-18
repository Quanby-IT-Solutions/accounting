import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	inspectionAndAcceptanceReportItems,
	inspectionAndAcceptanceReports,
	inventoryBatches,
	items,
	ppelcEntries,
	ppelcReports,
	propertyCardEntries,
	propertyCards,
	purchaseRequestItems,
	purchaseRequests,
	spcEntries,
	spcReports,
	splcEntries,
	splcReports,
	stockCards,
} from "@repo/db/schema"

type IarRow = typeof inspectionAndAcceptanceReports.$inferSelect

type IarWritePayload = {
	iarNo: string
	purchaseRequestRef: string
	poNo: string
	supplier: string
	entityName: string
	fundCluster: string
	invoiceNo: string
	iarDate: Date | null
	deliveryDate: Date | null
	responsibilityCenterCode: string
	dateReceived: Date | null
	remarks: string
	status: string
	inspectedById: string | null
	approvedById: string | null
}

type PurchaseRequestPostingLine = {
	itemId: number | null
	category: "Supplies" | "Semi-Expendable" | "PPE"
	stockNo: string
	description: string
	unit: string
	quantity: number
	unitCost: number
	totalCost: number
}

type IarItemPayload = {
	stockNo: string
	description: string
	unit: string
	quantity: string
	receivedQty?: string
	unitCost: string
	totalAmount: string
	rejectedQty?: string
	batchNo?: string
	manufacturingDate?: Date | null
	expiryDate?: Date | null
	warehouseLocation?: string
	remarks: string
}

@Injectable()
export class InspectionAndAcceptanceReportsService {
	private readonly db = createDBClient()

	private asOptionalString(value: unknown): string | undefined {
		if (typeof value !== "string") return undefined
		const trimmed = value.trim()
		return trimmed.length > 0 ? trimmed : undefined
	}

	private asString(value: unknown, fallback = ""): string {
		const parsed = this.asOptionalString(value)
		return parsed ?? fallback
	}

	private asNumericString(value: unknown, fallback = "0"): string {
		if (typeof value === "number" && Number.isFinite(value)) return value.toString()
		if (typeof value === "string") {
			const trimmed = value.trim()
			if (trimmed.length === 0) return fallback
			const numeric = Number(trimmed)
			return Number.isFinite(numeric) ? numeric.toString() : fallback
		}
		return fallback
	}

	private asDate(value: unknown): Date | null {
		if (!value) return null
		if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
		if (typeof value === "string") {
			const parsed = new Date(value)
			return Number.isNaN(parsed.getTime()) ? null : parsed
		}
		return null
	}

	private asBoolean(value: unknown, fallback = false): boolean {
		if (typeof value === "boolean") return value
		if (typeof value === "string") {
			const lower = value.toLowerCase().trim()
			if (lower === "true" || lower === "1" || lower === "yes") return true
			if (lower === "false" || lower === "0" || lower === "no") return false
		}
		if (typeof value === "number") return value !== 0
		return fallback
	}

	private calculateIsComplete(items: IarItemPayload[]): boolean {
		if (items.length === 0) return true
		for (const item of items) {
			const quantity = Number(item.quantity || "0")
			const receivedQty = Number(item.receivedQty || "0")
			if (receivedQty < quantity) return false
		}
		return true
	}

	private normalizePayload(payload: Record<string, unknown>, current?: IarRow): IarWritePayload {
		return {
			iarNo: this.asString(payload.iarNo, current?.iarNo ?? ""),
			purchaseRequestRef: this.asString(
				payload.purchaseRequestRef ?? payload.purchaseRequestNo ?? payload.requestRef,
				""
			),
			poNo: this.asString(payload.poNo, current?.poNo ?? ""),
			supplier: this.asString(payload.supplier, current?.supplier ?? ""),
			entityName: this.asString(payload.entityName, current?.entityName ?? ""),
			fundCluster: this.asString(payload.fundCluster, current?.fundCluster ?? ""),
			invoiceNo: this.asString(payload.invoiceNo, current?.invoiceNo ?? ""),
			iarDate: this.asDate(payload.iarDate) ?? current?.iarDate ?? null,
			deliveryDate: this.asDate(payload.deliveryDate) ?? current?.deliveryDate ?? null,
			responsibilityCenterCode: this.asString(
				payload.responsibilityCenterCode,
				current?.responsibilityCenterCode ?? ""
			),
			dateReceived: this.asDate(payload.dateReceived) ?? current?.dateReceived ?? null,

			remarks: this.asString(payload.remarks, current?.remarks ?? ""),
			status: this.asString(payload.status, current?.status ?? "Draft"),
			inspectedById: this.asOptionalString(payload.inspectedById) ?? current?.inspectedById ?? null,
			approvedById: this.asOptionalString(payload.approvedById) ?? current?.approvedById ?? null,
		}
	}

	private normalizeItems(payload: Record<string, unknown>): IarItemPayload[] {
		const rawItems = payload.items
		if (!Array.isArray(rawItems)) return []
		return rawItems
			.map(item => {
				if (!item || typeof item !== "object") return null
				const data = item as Record<string, unknown>
				const description = this.asString(data.description, "")
				if (!description) return null
				const quantity = this.asNumericString(data.quantity, "0")
				const unitCost = this.asNumericString(data.unitCost, "0")
				const fallbackTotal = (this.asNumber(quantity) * this.asNumber(unitCost)).toString()
				const result: IarItemPayload = {
					stockNo: this.asString(data.stockNo, ""),
					description,
					unit: this.asString(data.unit, ""),
					quantity,
					unitCost,
					totalAmount: this.asNumericString(data.totalAmount, fallbackTotal),
					remarks: this.asString(data.remarks, ""),
				}
				const rejectedQty = this.asOptionalString(data.rejectedQty)
				if (rejectedQty) result.rejectedQty = rejectedQty
				const receivedQty = this.asOptionalString(data.receivedQty)
				if (receivedQty) result.receivedQty = receivedQty
				const batchNo = this.asOptionalString(data.batchNo)
				if (batchNo) result.batchNo = batchNo
				const manufacturingDate = this.asDate(data.manufacturingDate)
				if (manufacturingDate) result.manufacturingDate = manufacturingDate
				const expiryDate = this.asDate(data.expiryDate)
				if (expiryDate) result.expiryDate = expiryDate
				const warehouseLocation = this.asOptionalString(data.warehouseLocation)
				if (warehouseLocation) result.warehouseLocation = warehouseLocation
				return result
			})
			.filter((item): item is IarItemPayload => item !== null)
	}

	private async resolvePurchaseRequestId(reference: string): Promise<number | null> {
		if (!reference) return null
		const [matched] = await this.db
			.select({ id: purchaseRequests.id })
			.from(purchaseRequests)
			.where(eq(purchaseRequests.prNo, reference))
			.limit(1)

		if (!matched) {
			throw new BadRequestException(`Purchase request reference "${reference}" was not found.`)
		}
		return matched.id
	}

	private async withPurchaseRequestAndBatch(rows: IarRow[]) {
		if (rows.length === 0) return []

		const purchaseRequestIds = Array.from(
			new Set(rows.map(row => row.purchaseRequestId).filter((id): id is number => id !== null))
		)
		const iarIds = rows.map(row => row.id)

		const purchaseRequestRefMap = new Map<number, string>()
		if (purchaseRequestIds.length > 0) {
			const refs = await this.db
				.select({ id: purchaseRequests.id, prNo: purchaseRequests.prNo })
				.from(purchaseRequests)
				.where(inArray(purchaseRequests.id, purchaseRequestIds))
			for (const ref of refs) {
				purchaseRequestRefMap.set(ref.id, ref.prNo)
			}
		}

		const batchByIarId = new Map<
			number,
			{
				batchNo: string
				manufacturingDate: Date | null
				expiryDate: Date | null
				warehouseLocation: string
			}
		>()
		const batches = await this.db
			.select({
				iarId: inventoryBatches.iarId,
				batchNo: inventoryBatches.batchNo,
				manufacturingDate: inventoryBatches.manufacturingDate,
				expiryDate: inventoryBatches.expiryDate,
				warehouseLocation: inventoryBatches.warehouseLocation,
				createdAt: inventoryBatches.createdAt,
			})
			.from(inventoryBatches)
			.where(inArray(inventoryBatches.iarId, iarIds))
			.orderBy(desc(inventoryBatches.createdAt))

		for (const batch of batches) {
			if (batch.iarId === null || batchByIarId.has(batch.iarId)) continue
			batchByIarId.set(batch.iarId, {
				batchNo: batch.batchNo ?? "",
				manufacturingDate: batch.manufacturingDate ?? null,
				expiryDate: batch.expiryDate ?? null,
				warehouseLocation: batch.warehouseLocation ?? "",
			})
		}

		const itemRows = await this.db
			.select({
				iarId: inspectionAndAcceptanceReportItems.inspectionAndAcceptanceReportId,
				lineNo: inspectionAndAcceptanceReportItems.lineNo,
				stockNo: inspectionAndAcceptanceReportItems.stockNo,
				description: inspectionAndAcceptanceReportItems.description,
				unit: inspectionAndAcceptanceReportItems.unit,
				quantity: inspectionAndAcceptanceReportItems.quantity,
				unitCost: inspectionAndAcceptanceReportItems.unitCost,
				totalAmount: inspectionAndAcceptanceReportItems.totalAmount,
				remarks: inspectionAndAcceptanceReportItems.remarks,
			})
			.from(inspectionAndAcceptanceReportItems)
			.where(inArray(inspectionAndAcceptanceReportItems.inspectionAndAcceptanceReportId, iarIds))
			.orderBy(inspectionAndAcceptanceReportItems.lineNo)

		const itemsByIarId = new Map<number, IarItemPayload[]>()
		for (const item of itemRows) {
			const list = itemsByIarId.get(item.iarId) ?? []
			list.push({
				stockNo: item.stockNo ?? "",
				description: item.description ?? "",
				unit: item.unit ?? "",
				quantity: item.quantity ?? "0",
				unitCost: item.unitCost ?? "0",
				totalAmount: item.totalAmount ?? "0",
				remarks: item.remarks ?? "",
			})
			itemsByIarId.set(item.iarId, list)
		}

		return rows.map(row => {
			const purchaseRequestRef =
				row.purchaseRequestId !== null
					? (purchaseRequestRefMap.get(row.purchaseRequestId) ?? "")
					: ""
			const batch = batchByIarId.get(row.id)
			return {
				...row,
				purchaseRequestRef,
				batchNo: batch?.batchNo ?? "",
				manufacturingDate: batch?.manufacturingDate ?? null,
				expiryDate: batch?.expiryDate ?? null,
				warehouseLocation: batch?.warehouseLocation ?? "",
				items: itemsByIarId.get(row.id) ?? [],
			}
		})
	}

	private asNumber(value: unknown): number {
		const parsed = Number(value ?? 0)
		return Number.isFinite(parsed) ? parsed : 0
	}

	private asAmount(value: number): string {
		return (Number.isFinite(value) ? value : 0).toFixed(2)
	}

	private buildToken(value: string | null | undefined, fallback = "ITEM"): string {
		const normalized = (value ?? "")
			.trim()
			.toUpperCase()
			.replace(/[^A-Z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
		return normalized.length > 0 ? normalized : fallback
	}

	private buildPeriod(date: Date | null): string {
		const source = date ?? new Date()
		const year = source.getUTCFullYear()
		const month = String(source.getUTCMonth() + 1).padStart(2, "0")
		return `${year}-${month}`
	}

	private normalizeCategory(value: unknown): "Supplies" | "Semi-Expendable" | "PPE" {
		if (value === "Semi-Expendable") return "Semi-Expendable"
		if (value === "PPE") return "PPE"
		return "Supplies"
	}

	private async resolvePostingLines(
		purchaseRequestId: number
	): Promise<PurchaseRequestPostingLine[]> {
		const requestLines = await this.db
			.select({
				itemId: purchaseRequestItems.itemId,
				stockNo: purchaseRequestItems.stockNo,
				unit: purchaseRequestItems.unit,
				itemDescription: purchaseRequestItems.itemDescription,
				quantity: purchaseRequestItems.quantity,
				unitCost: purchaseRequestItems.unitCost,
				totalCost: purchaseRequestItems.totalCost,
			})
			.from(purchaseRequestItems)
			.where(eq(purchaseRequestItems.purchaseRequestId, purchaseRequestId))

		const stockNos = Array.from(
			new Set(
				requestLines
					.map(line => line.stockNo?.trim())
					.filter((stockNo): stockNo is string => Boolean(stockNo))
			)
		)
		const itemIds = Array.from(
			new Set(requestLines.map(line => line.itemId).filter((id): id is number => id !== null))
		)

		const catalogById = new Map<
			number,
			{ id: number; stockNo: string; description: string; category: string }
		>()
		const catalogByStockNo = new Map<
			string,
			{ id: number; stockNo: string; description: string; category: string }
		>()
		if (itemIds.length > 0 || stockNos.length > 0) {
			const catalogRows = await this.db
				.select({
					id: items.id,
					stockNo: items.stockNo,
					description: items.description,
					category: items.category,
				})
				.from(items)

			for (const catalogRow of catalogRows) {
				if (itemIds.length > 0 && itemIds.includes(catalogRow.id)) {
					catalogById.set(catalogRow.id, catalogRow)
				}
				if (stockNos.length > 0 && stockNos.includes(catalogRow.stockNo)) {
					catalogByStockNo.set(catalogRow.stockNo, catalogRow)
				}
			}
		}

		return requestLines
			.map(line => {
				const byId = line.itemId !== null ? catalogById.get(line.itemId) : undefined
				const byStock = line.stockNo ? catalogByStockNo.get(line.stockNo) : undefined
				const catalog = byId ?? byStock

				const quantity = this.asNumber(line.quantity)
				if (quantity <= 0) return null

				const unitCost = this.asNumber(line.unitCost)
				const totalCost = this.asNumber(line.totalCost) || quantity * unitCost
				return {
					itemId: catalog?.id ?? line.itemId ?? null,
					category: this.normalizeCategory(catalog?.category),
					stockNo: (line.stockNo?.trim() || catalog?.stockNo || "").trim(),
					description: line.itemDescription || catalog?.description || "",
					unit: line.unit || "",
					quantity,
					unitCost,
					totalCost,
				} satisfies PurchaseRequestPostingLine
			})
			.filter((line): line is PurchaseRequestPostingLine => line !== null)
	}

	private async upsertStockCardFromIar(
		payload: IarWritePayload,
		prContext:
			| { entityName: string | null; fundCluster: string | null; officeSection: string | null }
			| undefined,
		line: PurchaseRequestPostingLine
	) {
		const stockToken = this.buildToken(line.stockNo, "SUP")
		const stockCardNo = `SC-${this.buildToken(payload.iarNo, "IAR")}-${stockToken}`.slice(0, 80)
		const now = new Date()
		const status = payload.status === "Approved" ? "Approved" : "Submitted"
		const warehouse = prContext?.officeSection || "Main Warehouse"
		const values = {
			stockCardNo,
			itemCode: line.stockNo || `ITEM-${stockToken}`,
			itemName: line.description || line.stockNo || "Supplies Item",
			warehouse,
			receiptQty: this.asAmount(line.quantity),
			issueQty: "0.00",
			balanceQty: this.asAmount(line.quantity),
			referenceDoc: `IAR:${payload.iarNo}`,
			transactionDate: payload.deliveryDate,
			status,
			updatedAt: now,
		}

		const [existing] = await this.db
			.select({ id: stockCards.id })
			.from(stockCards)
			.where(eq(stockCards.stockCardNo, stockCardNo))
			.limit(1)

		if (existing) {
			await this.db.update(stockCards).set(values).where(eq(stockCards.id, existing.id))
			return
		}

		await this.db.insert(stockCards).values({
			...values,
			createdAt: now,
		})
	}

	private async upsertSemiExpendableLedgersFromIar(
		payload: IarWritePayload,
		prContext:
			| { entityName: string | null; fundCluster: string | null; officeSection: string | null }
			| undefined,
		line: PurchaseRequestPostingLine
	) {
		const now = new Date()
		const status = payload.status === "Approved" ? "Approved" : "Submitted"
		const token = this.buildToken(line.stockNo, "SE")
		const warehouse = prContext?.officeSection || "Main Warehouse"
		const entityName = prContext?.entityName || null
		const fundCluster = prContext?.fundCluster || null
		const description = line.description || line.stockNo || "Semi-Expendable Item"
		const stockNo = line.stockNo || `SE-${token}`

		const spcNo = `SPC-${this.buildToken(payload.iarNo, "IAR")}-${token}`.slice(0, 80)
		const [existingSpc] = await this.db
			.select({ id: spcReports.id })
			.from(spcReports)
			.where(eq(spcReports.spcNo, spcNo))
			.limit(1)

		const spcValues = {
			spcNo,
			entityName,
			fundCluster,
			semiExpendableProperty: description,
			semiExpendablePropertyNumber: stockNo,
			itemCode: stockNo,
			itemName: description,
			description,
			warehouse,
			stockNo,
			unit: line.unit || null,
			unitCost: this.asAmount(line.unitCost),
			onHandQty: this.asAmount(line.quantity),
			status,
			updatedAt: now,
		}

		const spcId = existingSpc
			? existingSpc.id
			: (
					await this.db
						.insert(spcReports)
						.values({
							...spcValues,
							createdAt: now,
						})
						.returning({ id: spcReports.id })
				)[0]?.id
		if (!spcId) throw new BadRequestException("Failed to post SPC ledger row.")
		if (existingSpc) {
			await this.db.update(spcReports).set(spcValues).where(eq(spcReports.id, spcId))
		}
		await this.db.delete(spcEntries).where(eq(spcEntries.spcId, spcId))
		await this.db.insert(spcEntries).values({
			spcId,
			lineNo: 1,
			entryDate: payload.deliveryDate,
			reference: payload.iarNo,
			receiptQty: this.asAmount(line.quantity),
			receiptUnitCost: this.asAmount(line.unitCost),
			receiptTotalCost: this.asAmount(line.totalCost),
			itemNo: stockNo,
			issueTransferDisposalQty: "0.00",
			issueTransferDisposalOfficeOfficer: null,
			balanceQty: this.asAmount(line.quantity),
			amount: this.asAmount(line.totalCost),
			remarks: "Auto-posted from IAR approval",
			createdAt: now,
			updatedAt: now,
		})

		const splcNo = `SPLC-${this.buildToken(payload.iarNo, "IAR")}-${token}`.slice(0, 80)
		const [existingSplc] = await this.db
			.select({ id: splcReports.id })
			.from(splcReports)
			.where(eq(splcReports.splcNo, splcNo))
			.limit(1)

		const splcValues = {
			splcNo,
			entityName,
			fundCluster,
			semiExpendableProperty: description,
			uacsObjectCode: null,
			repairHistory: null,
			propertyNo: stockNo,
			description,
			location: warehouse,
			custodian: prContext?.officeSection || "Supply Officer",
			acquisitionCost: this.asAmount(line.totalCost),
			accumulatedDepreciation: "0.00",
			bookValue: this.asAmount(line.totalCost),
			status,
			updatedAt: now,
		}

		const splcId = existingSplc
			? existingSplc.id
			: (
					await this.db
						.insert(splcReports)
						.values({
							...splcValues,
							createdAt: now,
						})
						.returning({ id: splcReports.id })
				)[0]?.id
		if (!splcId) throw new BadRequestException("Failed to post SPLC ledger row.")
		if (existingSplc) {
			await this.db.update(splcReports).set(splcValues).where(eq(splcReports.id, splcId))
		}
		await this.db.delete(splcEntries).where(eq(splcEntries.splcId, splcId))
		await this.db.insert(splcEntries).values({
			splcId,
			lineNo: 1,
			entryDate: payload.deliveryDate,
			reference: payload.iarNo,
			receiptQty: this.asAmount(line.quantity),
			unitCost: this.asAmount(line.unitCost),
			totalCost: this.asAmount(line.totalCost),
			issuesTransfersAdjustments: null,
			accumulatedImpairmentLosses: "0.00",
			adjustedCost: this.asAmount(line.totalCost),
			natureOfRepair: null,
			amount: this.asAmount(line.totalCost),
			createdAt: now,
			updatedAt: now,
		})
	}

	private async upsertPpeLedgersFromIar(
		payload: IarWritePayload,
		prContext:
			| { entityName: string | null; fundCluster: string | null; officeSection: string | null }
			| undefined,
		line: PurchaseRequestPostingLine
	) {
		const now = new Date()
		const status = payload.status === "Approved" ? "Approved" : "Submitted"
		const token = this.buildToken(line.stockNo, "PPE")
		const warehouse = prContext?.officeSection || "Main Warehouse"
		const entityName = prContext?.entityName || null
		const fundCluster = prContext?.fundCluster || null
		const description = line.description || line.stockNo || "PPE Item"
		const propertyNo = line.stockNo || `PPE-${token}`

		const propertyCardNo = `PC-${this.buildToken(payload.iarNo, "IAR")}-${token}`.slice(0, 80)
		const [existingPropertyCard] = await this.db
			.select({ id: propertyCards.id })
			.from(propertyCards)
			.where(eq(propertyCards.propertyCardNo, propertyCardNo))
			.limit(1)

		const propertyCardValues = {
			propertyCardNo,
			entityName,
			fundCluster,
			propertyPlantEquipment: description,
			propertyNumber: propertyNo,
			propertyNo,
			description,
			custodian: prContext?.officeSection || "Supply Officer",
			location: warehouse,
			actionType: "Receipt",
			referenceDoc: payload.iarNo,
			actionDate: payload.deliveryDate,
			status,
			updatedAt: now,
		}

		const propertyCardId = existingPropertyCard
			? existingPropertyCard.id
			: (
					await this.db
						.insert(propertyCards)
						.values({
							...propertyCardValues,
							createdAt: now,
						})
						.returning({ id: propertyCards.id })
				)[0]?.id
		if (!propertyCardId) throw new BadRequestException("Failed to post Property Card row.")
		if (existingPropertyCard) {
			await this.db
				.update(propertyCards)
				.set(propertyCardValues)
				.where(eq(propertyCards.id, propertyCardId))
		}
		await this.db
			.delete(propertyCardEntries)
			.where(eq(propertyCardEntries.propertyCardId, propertyCardId))
		await this.db.insert(propertyCardEntries).values({
			propertyCardId,
			lineNo: 1,
			entryDate: payload.deliveryDate,
			referenceParNo: payload.iarNo,
			receiptQty: this.asAmount(line.quantity),
			issueTransferDisposalQty: "0.00",
			issueTransferDisposalOfficeOfficer: null,
			balanceQty: this.asAmount(line.quantity),
			amount: this.asAmount(line.totalCost),
			remarks: "Auto-posted from IAR approval",
			createdAt: now,
			updatedAt: now,
		})

		const ppelcNo = `PPELC-${this.buildToken(payload.iarNo, "IAR")}-${token}`.slice(0, 80)
		const [existingPpelc] = await this.db
			.select({ id: ppelcReports.id })
			.from(ppelcReports)
			.where(eq(ppelcReports.ppelcNo, ppelcNo))
			.limit(1)

		const ppelcValues = {
			ppelcNo,
			entityName,
			fundCluster,
			propertyPlantEquipment: description,
			description,
			objectAccountCode: null,
			estimatedUsefulLife: null,
			rateOfDepreciation: null,
			period: this.buildPeriod(payload.deliveryDate),
			assetClass: "PPE",
			beginningBalance: "0.00",
			additions: this.asAmount(line.totalCost),
			deductions: "0.00",
			endingBalance: this.asAmount(line.totalCost),
			status,
			updatedAt: now,
		}

		const ppelcId = existingPpelc
			? existingPpelc.id
			: (
					await this.db
						.insert(ppelcReports)
						.values({
							...ppelcValues,
							createdAt: now,
						})
						.returning({ id: ppelcReports.id })
				)[0]?.id
		if (!ppelcId) throw new BadRequestException("Failed to post PPELC row.")
		if (existingPpelc) {
			await this.db.update(ppelcReports).set(ppelcValues).where(eq(ppelcReports.id, ppelcId))
		}
		await this.db.delete(ppelcEntries).where(eq(ppelcEntries.ppelcId, ppelcId))
		await this.db.insert(ppelcEntries).values({
			ppelcId,
			lineNo: 1,
			entryDate: payload.deliveryDate,
			reference: payload.iarNo,
			qty: this.asAmount(line.quantity),
			receiptQty: this.asAmount(line.quantity),
			unitCost: this.asAmount(line.unitCost),
			totalCost: this.asAmount(line.totalCost),
			accumulatedDepreciation: "0.00",
			accumulatedImpairmentLosses: "0.00",
			adjustmentsIssuesTransfer: null,
			adjustedCost: this.asAmount(line.totalCost),
			repairHistory: null,
			natureOfRepair: null,
			amount: this.asAmount(line.totalCost),
			createdAt: now,
			updatedAt: now,
		})
	}

	private async syncIarItems(
		iarId: number,
		payload: Record<string, unknown>,
		purchaseRequestId: number | null
	) {
		await this.db
			.delete(inspectionAndAcceptanceReportItems)
			.where(eq(inspectionAndAcceptanceReportItems.inspectionAndAcceptanceReportId, iarId))

		let items = this.normalizeItems(payload)
		if (items.length === 0 && purchaseRequestId) {
			const postingLines = await this.resolvePostingLines(purchaseRequestId)
			items = postingLines.map(line => ({
				stockNo: line.stockNo,
				description: line.description,
				unit: line.unit,
				quantity: this.asAmount(line.quantity),
				unitCost: this.asAmount(line.unitCost),
				totalAmount: this.asAmount(line.totalCost),
				remarks: "",
			}))
		}
		if (items.length === 0) return

		const now = new Date()
		await this.db.insert(inspectionAndAcceptanceReportItems).values(
			items.map((item, index) => ({
				inspectionAndAcceptanceReportId: iarId,
				lineNo: index + 1,
				stockNo: item.stockNo || null,
				description: item.description,
				unit: item.unit || null,
				quantity: item.quantity,
				unitCost: item.unitCost,
				totalAmount: item.totalAmount,
				remarks: item.remarks || null,
				createdAt: now,
				updatedAt: now,
			}))
		)
	}

	private async syncInventoryBatches(
		iarId: number,
		payload: IarWritePayload,
		rawPayload: Record<string, unknown>,
		purchaseRequestId: number | null
	) {
		await this.db.delete(inventoryBatches).where(eq(inventoryBatches.iarId, iarId))
		if (!purchaseRequestId) return
		if (payload.status !== "Approved") return

		const postingLines = await this.resolvePostingLines(purchaseRequestId)
		const items = this.normalizeItems(rawPayload)
		const now = new Date()
		const batches = postingLines
			.filter(line => line.itemId !== null)
			.map((line, index) => {
				const matchingItem = items.find(
					item => item.stockNo === line.stockNo || item.description === line.description
				)
				return {
					itemId: line.itemId!,
					iarId,
					batchNo: matchingItem?.batchNo || `${payload.iarNo}-B${index + 1}`,
					manufacturingDate: matchingItem?.manufacturingDate || null,
					expiryDate: matchingItem?.expiryDate || null,
					initialQty: this.asAmount(line.quantity),
					availableQty: this.asAmount(line.quantity),
					unitCost: this.asAmount(line.unitCost),
					acquisitionDate: payload.deliveryDate,
					accumulatedDepreciation: "0.00",
					bookValue: this.asAmount(line.totalCost),
					warehouseLocation: matchingItem?.warehouseLocation || null,
					status: "Available",
					createdAt: now,
					updatedAt: now,
				}
			})

		if (batches.length > 0) {
			await this.db.insert(inventoryBatches).values(batches)
		}

		const [prContext] = await this.db
			.select({
				entityName: purchaseRequests.entityName,
				fundCluster: purchaseRequests.fundCluster,
				officeSection: purchaseRequests.officeSection,
			})
			.from(purchaseRequests)
			.where(eq(purchaseRequests.id, purchaseRequestId))
			.limit(1)

		for (const line of postingLines) {
			if (line.category === "Supplies") {
				await this.upsertStockCardFromIar(payload, prContext, line)
				continue
			}
			if (line.category === "Semi-Expendable") {
				await this.upsertSemiExpendableLedgersFromIar(payload, prContext, line)
				continue
			}
			await this.upsertPpeLedgersFromIar(payload, prContext, line)
		}
	}

	private async getRow(id: number) {
		const [row] = await this.db
			.select()
			.from(inspectionAndAcceptanceReports)
			.where(eq(inspectionAndAcceptanceReports.id, id))
			.limit(1)

		if (!row) throw new NotFoundException("InspectionAndAcceptanceReports record not found")
		return row
	}

	async list() {
		const rows = await this.db
			.select()
			.from(inspectionAndAcceptanceReports)
			.orderBy(desc(inspectionAndAcceptanceReports.createdAt))
		return this.withPurchaseRequestAndBatch(rows)
	}

	async get(id: number) {
		const row = await this.getRow(id)
		const [enriched] = await this.withPurchaseRequestAndBatch([row])
		return enriched
	}

	async create(payload: Record<string, unknown>) {
		const normalized = this.normalizePayload(payload)
		if (!normalized.iarNo) throw new BadRequestException("IAR No. is required.")
		if (!normalized.poNo) throw new BadRequestException("PO Number is required.")
		if (!normalized.supplier) throw new BadRequestException("Supplier is required.")

		const purchaseRequestId = await this.resolvePurchaseRequestId(normalized.purchaseRequestRef)
		const items = this.normalizeItems(payload)
		const isComplete = this.calculateIsComplete(items)
		const now = new Date()
		const [created] = await this.db
			.insert(inspectionAndAcceptanceReports)
			.values({
				iarNo: normalized.iarNo,
				purchaseRequestId,
				purchaseRequestRef: normalized.purchaseRequestRef,
				poNo: normalized.poNo,
				supplier: normalized.supplier,
				entityName: normalized.entityName,
				fundCluster: normalized.fundCluster,
				invoiceNo: normalized.invoiceNo,
				iarDate: normalized.iarDate,
				deliveryDate: normalized.deliveryDate,
				responsibilityCenterCode: normalized.responsibilityCenterCode,
				dateReceived: normalized.dateReceived,
				isComplete,
				remarks: normalized.remarks,
				status: normalized.status || "Draft",
				inspectedById: normalized.inspectedById,
				approvedById: normalized.approvedById,
				createdAt: now,
				updatedAt: now,
			})
			.returning()
		if (!created) {
			throw new BadRequestException("Failed to create Inspection and Acceptance Report.")
		}

		await this.syncIarItems(created.id, payload, purchaseRequestId)
		await this.syncInventoryBatches(created.id, normalized, payload, purchaseRequestId)
		const [enriched] = await this.withPurchaseRequestAndBatch([created])
		return enriched
	}

	async update(id: number, payload: Record<string, unknown>) {
		const current = await this.getRow(id)
		const normalized = this.normalizePayload(payload, current)

		const incomingReference = this.asOptionalString(
			payload.purchaseRequestRef ?? payload.purchaseRequestNo ?? payload.requestRef
		)
		const purchaseRequestId =
			incomingReference !== undefined
				? await this.resolvePurchaseRequestId(incomingReference)
				: (current.purchaseRequestId ?? null)

		const items = this.normalizeItems(payload)
		const isComplete = this.calculateIsComplete(items)

		const [updated] = await this.db
			.update(inspectionAndAcceptanceReports)
			.set({
				iarNo: normalized.iarNo,
				purchaseRequestId,
				purchaseRequestRef: normalized.purchaseRequestRef,
				poNo: normalized.poNo,
				supplier: normalized.supplier,
				entityName: normalized.entityName,
				fundCluster: normalized.fundCluster,
				invoiceNo: normalized.invoiceNo,
				iarDate: normalized.iarDate,
				deliveryDate: normalized.deliveryDate,
				responsibilityCenterCode: normalized.responsibilityCenterCode,
				dateReceived: normalized.dateReceived,
				isComplete,
				remarks: normalized.remarks,
				status: normalized.status,
				inspectedById: normalized.inspectedById,
				approvedById: normalized.approvedById,
				updatedAt: new Date(),
			})
			.where(eq(inspectionAndAcceptanceReports.id, id))
			.returning()
		if (!updated) {
			throw new NotFoundException("InspectionAndAcceptanceReports record not found")
		}

		await this.syncIarItems(id, payload, purchaseRequestId)
		await this.syncInventoryBatches(id, normalized, payload, purchaseRequestId)
		const [enriched] = await this.withPurchaseRequestAndBatch([updated])
		return enriched
	}

	async remove(id: number) {
		await this.getRow(id)
		await this.db.delete(inventoryBatches).where(eq(inventoryBatches.iarId, id))
		await this.db
			.delete(inspectionAndAcceptanceReportItems)
			.where(eq(inspectionAndAcceptanceReportItems.inspectionAndAcceptanceReportId, id))
		await this.db
			.delete(inspectionAndAcceptanceReports)
			.where(eq(inspectionAndAcceptanceReports.id, id))
		return { ok: true, id }
	}
}
