import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { createDBClient } from "@repo/db/client"
import { gamPageCollections } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

export const stockMovementInput = z
	.object({
		id: z.uuid(),
		itemId: z.string().trim().min(1).max(120),
		date: z.iso.date(),
		direction: z.enum(["in", "out"]),
		quantity: z.number().int().min(1).max(500),
		reference: z.string().trim().min(1).max(120),
		party: z.string().trim().max(120).optional(),
		remarks: z.string().trim().max(500).optional(),
	})
	.strict()

type StockItem = {
	id: string
	itemCode: string
	description: string
	category: string
	officeWarehouse: string
	lifecycleStatus: string
	pickingCriteria?: string
	minStock: number
}
type StockUnit = {
	unitId: string
	batchNo: string
	itemCode: string
	status: string
	createdAt: string
	expiryDate?: string | null
	issuedTo?: string | null
	issuedAt?: string | null
	issueReference?: string
	updatedAt: string
}
type StockBatch = { id: string; batchNo: string; itemCode: string; onHand: number; status: string }
type StockMovement = {
	id: string
	itemId: string
	date: string
	documentType: string
	quantity: number
	referenceDoc: string
	party?: string
	remarks?: string
}
const keys = ["items-v3", "units-v1", "movements-v3"] as const

@Injectable()
export class InventoryMovementService {
	private readonly db = createDBClient()

	async move(input: z.infer<typeof stockMovementInput>, actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Inventory posting access is required.")
		parsePhilippineBusinessDate(input.date)
		if (input.direction === "out" && !input.party)
			throw new BadRequestException("Enter the recipient for stock issued.")
		const moduleKey = `supply-inventory-item:company:${actor.companyId}`
		const batchModuleKey = `supply-batch-expiry-monitoring:company:${actor.companyId}`
		const batchScope = and(
			eq(gamPageCollections.moduleKey, batchModuleKey),
			eq(gamPageCollections.collectionKey, "batches")
		)
		return this.db.transaction(async tx => {
			await tx
				.insert(gamPageCollections)
				.values(
					keys.map(collectionKey => ({
						moduleKey,
						collectionKey,
						payload: [],
						updatedBy: actor.id,
					}))
				)
				.onConflictDoNothing()
			const rows = await tx
				.select()
				.from(gamPageCollections)
				.where(
					and(
						eq(gamPageCollections.moduleKey, moduleKey),
						inArray(gamPageCollections.collectionKey, keys)
					)
				)
				.orderBy(gamPageCollections.collectionKey)
				.for("update")
			const collections = new Map(rows.map(row => [row.collectionKey, row.payload]))
			const items = collections.get("items-v3") as StockItem[]
			const units = collections.get("units-v1") as StockUnit[]
			const movements = collections.get("movements-v3") as StockMovement[]
			if (![items, units, movements].every(Array.isArray))
				throw new ConflictException("The inventory collections could not be read.")
			const prior = movements.find(row => row.id === input.id)
			const documentType = input.direction === "in" ? "Stock in" : "Stock out"
			if (prior) {
				if (
					prior.itemId !== input.itemId ||
					prior.date !== input.date ||
					prior.documentType !== documentType ||
					prior.quantity !== input.quantity ||
					prior.referenceDoc !== input.reference ||
					(prior.party ?? "") !== (input.party ?? "") ||
					(prior.remarks ?? "") !== (input.remarks ?? "")
				)
					throw new ConflictException("This movement was already recorded with different details.")
				return { id: input.id }
			}
			const item = items.find(row => row.id === input.itemId)
			if (!item) throw new NotFoundException("Inventory item was not found.")
			if (item.lifecycleStatus !== "Active")
				throw new ConflictException("Stock can move only for an active item.")
			const available = units.filter(
				unit => unit.itemCode === item.itemCode && unit.status === "available"
			)
			if (input.direction === "out" && input.quantity > available.length)
				throw new ConflictException("There is insufficient available stock.")
			const now = new Date()
			const timestamp = now.toISOString()
			const batchNo = `RCV-${input.id.slice(-12).toUpperCase()}`
			const issuedAt = `${input.date}T00:00:00+08:00`
			let updatedUnits: StockUnit[]
			if (input.direction === "in") {
				const newUnits = Array.from({ length: input.quantity }, (_, index) => {
					const sequence = String(index + 1).padStart(4, "0")
					const compact = (value: string) =>
						value
							.toUpperCase()
							.replace(/[^A-Z0-9]/g, "")
							.slice(-4)
							.padStart(4, "0")
					return {
						unitId: `UNIT-${item.itemCode}-${batchNo}-${sequence}`,
						itemCode: item.itemCode,
						itemDescription: item.description,
						batchNo,
						barcode: `BC-${compact(item.itemCode)}-${compact(batchNo)}-${sequence}`,
						status: "available",
						warehouse: item.officeWarehouse,
						createdAt: timestamp,
						updatedAt: timestamp,
					}
				})
				updatedUnits = [...units, ...newUnits]
			} else {
				available.sort((a, b) => {
					const fifo = a.createdAt.localeCompare(b.createdAt) || a.unitId.localeCompare(b.unitId)
					if (item.pickingCriteria === "LIFO") return -fifo
					if (item.pickingCriteria === "FEFO")
						return (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999") || fifo
					return fifo
				})
				const selected = new Set(available.slice(0, input.quantity).map(unit => unit.unitId))
				updatedUnits = units.map(unit =>
					selected.has(unit.unitId)
						? {
								...unit,
								status: "issued",
								issuedTo: input.party,
								issuedAt,
								issueReference: input.reference,
								updatedAt: timestamp,
							}
						: unit
				)
			}
			const qtyAfter =
				available.length + (input.direction === "in" ? input.quantity : -input.quantity)
			const movement = {
				id: input.id,
				date: input.date,
				itemId: item.id,
				itemCode: item.itemCode,
				description: item.description,
				documentType,
				quantity: input.quantity,
				referenceDoc: input.reference,
				enteredBy: actor.name,
				qtyBefore: available.length,
				qtyAfter,
				party: input.party,
				remarks: input.remarks,
			}
			await tx
				.insert(gamPageCollections)
				.values({
					moduleKey: batchModuleKey,
					collectionKey: "batches",
					payload: [],
					updatedBy: actor.id,
				})
				.onConflictDoNothing()
			const [batchCollection] = await tx
				.select()
				.from(gamPageCollections)
				.where(batchScope)
				.for("update")
			if (!Array.isArray(batchCollection?.payload))
				throw new ConflictException("The stock batches could not be read.")
			const batchQuantities = new Map<string, number>()
			for (const unit of updatedUnits) {
				if (unit.itemCode === item.itemCode && unit.status === "available")
					batchQuantities.set(unit.batchNo, (batchQuantities.get(unit.batchNo) ?? 0) + 1)
			}
			const batches = (batchCollection.payload as StockBatch[]).map(batch => {
				if (batch.itemCode !== item.itemCode) return batch
				const onHand = batchQuantities.get(batch.batchNo) ?? 0
				return { ...batch, onHand, status: onHand ? batch.status : "Depleted" }
			})
			if (input.direction === "in") {
				const batch = {
					id: input.id,
					batchNo,
					itemCode: item.itemCode,
					itemName: item.description,
					category: item.category,
					onHand: input.quantity,
					status: "Healthy",
					warehouse: item.officeWarehouse,
					mfgDate: "",
					expiryDate: null,
				}
				batches.push(batch)
			}
			await tx
				.update(gamPageCollections)
				.set({ payload: batches, updatedBy: actor.id, updatedAt: now })
				.where(batchScope)
			const stockStatus =
				qtyAfter === 0 ? "Out of Stock" : qtyAfter <= item.minStock ? "Low Stock" : "In Stock"
			const updatedItems = items.map(row =>
				row.id === item.id ? { ...row, quantity: qtyAfter, stockStatus, updatedAt: timestamp } : row
			)
			const changes = [
				["items-v3", updatedItems],
				["units-v1", updatedUnits],
				["movements-v3", [movement, ...movements]],
			] as const
			for (const [collectionKey, payload] of changes) {
				await tx
					.update(gamPageCollections)
					.set({ payload, updatedBy: actor.id, updatedAt: now })
					.where(
						and(
							eq(gamPageCollections.moduleKey, moduleKey),
							eq(gamPageCollections.collectionKey, collectionKey)
						)
					)
			}
			await recordWorkspaceAudit(tx, {
				companyId: actor.companyId,
				userId: actor.id,
				userName: actor.name,
				action: "create",
				module: "inventory",
				entityName: "Stock movement",
				entityId: input.id,
				reference: input.reference,
				activity: `${movement.documentType} ${item.itemCode} (${input.quantity}).`,
				newValues: { quantity: input.quantity, qtyBefore: available.length, qtyAfter },
			})
			return { id: input.id }
		})
	}
}
