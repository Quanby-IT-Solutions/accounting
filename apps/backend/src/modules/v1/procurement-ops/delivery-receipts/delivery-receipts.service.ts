import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	deliveryReceiptLines,
	deliveryReceipts,
	suppliers,
	supplyPurchaseOrders,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type DeliveryReceiptRecord = V1Outputs["deliveryReceipts"]["list"][number]
type ListDeliveryReceiptsInput = V1Inputs["deliveryReceipts"]["list"]
type CreateDeliveryReceiptInput = V1Inputs["deliveryReceipts"]["create"]
type UpdateDeliveryReceiptInput = V1Inputs["deliveryReceipts"]["update"]
type SetDeliveryReceiptStatusInput = V1Inputs["deliveryReceipts"]["setStatus"]

function toDateInput(value?: string) {
	if (!value || value.trim().length === 0) return null
	return new Date(value)
}

function toDateOnly(value: Date | null | undefined) {
	return value ? value.toISOString().slice(0, 10) : ""
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : ""
}

function toNumericString(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

@Injectable()
export class DeliveryReceiptsService {
	private readonly db = createDBClient()

	async list(filters?: ListDeliveryReceiptsInput): Promise<DeliveryReceiptRecord[]> {
		const rows = await this.db
			.select()
			.from(deliveryReceipts)
			.orderBy(desc(deliveryReceipts.createdAt))

		const records = await Promise.all(rows.map(row => this.mapRow(row)))
		return records.filter(record => {
			if (filters?.status && record.status !== filters.status) return false
			if (filters?.poNo && record.poNo !== filters.poNo) return false
			if (filters?.search?.trim()) {
				const needle = filters.search.toLowerCase()
				const haystack = `${record.drNo} ${record.poNo} ${record.supplierName}`.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async get(drNo: string): Promise<DeliveryReceiptRecord> {
		const [row] = await this.db
			.select()
			.from(deliveryReceipts)
			.where(eq(deliveryReceipts.drNo, drNo))
			.limit(1)

		if (!row) throw new NotFoundException("Delivery receipt not found")
		return this.mapRow(row)
	}

	async create(input: CreateDeliveryReceiptInput): Promise<DeliveryReceiptRecord> {
		const po = await this.getSupplyPurchaseOrder(input.poNo)
		const drNo = `DR-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(deliveryReceipts)
			.values({
				drNo,
				poId: po.id,
				supplierId: input.supplierId ?? po.supplierId ?? null,
				deliveryDate: toDateInput(input.deliveryDate),
				status: input.status ?? "Draft",
				createdById: input.createdById ?? null,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create delivery receipt")

		await this.db.insert(deliveryReceiptLines).values(
			input.lineItems.map((line, index) => ({
				drId: created.id,
				lineNo: index + 1,
				itemDescription: line.itemDescription,
				quantityReceived: line.quantityReceived,
				condition: line.condition ?? null,
				remarks: line.remarks ?? null,
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
		)

		return this.get(drNo)
	}

	async update(input: UpdateDeliveryReceiptInput): Promise<DeliveryReceiptRecord> {
		const [existing] = await this.db
			.select()
			.from(deliveryReceipts)
			.where(eq(deliveryReceipts.drNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Delivery receipt not found")

		const po = input.poNo
			? await this.getSupplyPurchaseOrder(input.poNo)
			: await this.getSupplyPurchaseOrderById(existing.poId)

		await this.db
			.update(deliveryReceipts)
			.set({
				poId: po.id,
				supplierId:
					input.supplierId ??
					(input.poNo ? (po.supplierId ?? null) : (existing.supplierId ?? po.supplierId ?? null)),
				deliveryDate:
					input.deliveryDate !== undefined
						? toDateInput(input.deliveryDate)
						: existing.deliveryDate,
				status: input.status ?? existing.status,
				createdById:
					input.createdById !== undefined ? input.createdById || null : existing.createdById,
				updatedAt: new Date(),
			})
			.where(eq(deliveryReceipts.id, existing.id))

		if (input.lineItems) {
			await this.db.delete(deliveryReceiptLines).where(eq(deliveryReceiptLines.drId, existing.id))

			if (input.lineItems.length > 0) {
				await this.db.insert(deliveryReceiptLines).values(
					input.lineItems.map((line, index) => ({
						drId: existing.id,
						lineNo: index + 1,
						itemDescription: line.itemDescription,
						quantityReceived: line.quantityReceived,
						condition: line.condition ?? null,
						remarks: line.remarks ?? null,
						createdAt: new Date(),
						updatedAt: new Date(),
					}))
				)
			}
		}

		return this.get(input.id)
	}

	async setStatus(input: SetDeliveryReceiptStatusInput): Promise<DeliveryReceiptRecord> {
		const [existing] = await this.db
			.select({ id: deliveryReceipts.id })
			.from(deliveryReceipts)
			.where(eq(deliveryReceipts.drNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Delivery receipt not found")

		await this.db
			.update(deliveryReceipts)
			.set({ status: input.status, updatedAt: new Date() })
			.where(eq(deliveryReceipts.id, existing.id))

		return this.get(input.id)
	}

	async remove(drNo: string) {
		const [existing] = await this.db
			.select({ id: deliveryReceipts.id })
			.from(deliveryReceipts)
			.where(eq(deliveryReceipts.drNo, drNo))
			.limit(1)

		if (!existing) throw new NotFoundException("Delivery receipt not found")

		await this.db.delete(deliveryReceipts).where(eq(deliveryReceipts.id, existing.id))
		return { ok: true, id: drNo }
	}

	private async getSupplyPurchaseOrder(poNo: string) {
		const [row] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, poNo))
			.limit(1)

		if (!row) throw new NotFoundException(`Supply purchase order ${poNo} not found`)
		return row
	}

	private async getSupplyPurchaseOrderById(id: number) {
		const [row] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.id, id))
			.limit(1)

		if (!row) throw new NotFoundException("Linked supply purchase order not found")
		return row
	}

	private async mapRow(row: typeof deliveryReceipts.$inferSelect): Promise<DeliveryReceiptRecord> {
		const po = await this.getSupplyPurchaseOrderById(row.poId)
		const [supplier] =
			(row.supplierId ?? po.supplierId)
				? await this.db
						.select()
						.from(suppliers)
						.where(eq(suppliers.id, row.supplierId ?? po.supplierId ?? 0))
						.limit(1)
				: []

		const lineItems = await this.db
			.select()
			.from(deliveryReceiptLines)
			.where(eq(deliveryReceiptLines.drId, row.id))
			.orderBy(deliveryReceiptLines.lineNo)

		return {
			id: row.drNo,
			drNo: row.drNo,
			poNo: po.poNo,
			supplierId: row.supplierId ?? po.supplierId ?? null,
			supplierName: supplier?.name ?? "",
			deliveryDate: toDateOnly(row.deliveryDate),
			status: row.status as DeliveryReceiptRecord["status"],
			createdById: row.createdById ?? "",
			lineItems: lineItems.map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				itemDescription: line.itemDescription,
				quantityReceived: toNumericString(line.quantityReceived),
				condition: line.condition ?? undefined,
				remarks: line.remarks ?? undefined,
			})),
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}
}
