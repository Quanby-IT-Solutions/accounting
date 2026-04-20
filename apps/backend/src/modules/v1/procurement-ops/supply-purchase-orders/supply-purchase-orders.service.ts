import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { suppliers, supplyPurchaseOrderLines, supplyPurchaseOrders } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SupplyPurchaseOrderRecord = V1Outputs["supplyPurchaseOrders"]["list"][number]
type ListSupplyPurchaseOrdersInput = V1Inputs["supplyPurchaseOrders"]["list"]
type CreateSupplyPurchaseOrderInput = V1Inputs["supplyPurchaseOrders"]["create"]
type UpdateSupplyPurchaseOrderInput = V1Inputs["supplyPurchaseOrders"]["update"]
type SetSupplyPurchaseOrderStatusInput = V1Inputs["supplyPurchaseOrders"]["setStatus"]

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

function computeLineTotal(quantity: string, unitPrice: string) {
	return (Number(quantity || 0) * Number(unitPrice || 0)).toFixed(2)
}

function computeGrandTotal(lineItems: Array<{ quantity: string; unitPrice: string }>) {
	return lineItems
		.reduce((sum, line) => sum + Number(computeLineTotal(line.quantity, line.unitPrice)), 0)
		.toFixed(2)
}

@Injectable()
export class SupplyPurchaseOrdersService {
	private readonly db = createDBClient()

	async list(filters?: ListSupplyPurchaseOrdersInput): Promise<SupplyPurchaseOrderRecord[]> {
		const rows = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.orderBy(desc(supplyPurchaseOrders.createdAt))

		const records = await Promise.all(rows.map(row => this.mapRow(row)))
		return records.filter(record => {
			if (filters?.status && record.status !== filters.status) return false
			if (filters?.supplierId !== undefined && record.supplierId !== filters.supplierId)
				return false
			if (filters?.search?.trim()) {
				const needle = filters.search.toLowerCase()
				const haystack =
					`${record.poNo} ${record.prReference} ${record.obrReference} ${record.supplierName}`.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async get(poNo: string): Promise<SupplyPurchaseOrderRecord> {
		const [row] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, poNo))
			.limit(1)

		if (!row) throw new NotFoundException("Supply purchase order not found")
		return this.mapRow(row)
	}

	async create(input: CreateSupplyPurchaseOrderInput): Promise<SupplyPurchaseOrderRecord> {
		const poNo = `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`
		const totalAmount = computeGrandTotal(input.lineItems)

		const [created] = await this.db
			.insert(supplyPurchaseOrders)
			.values({
				poNo,
				prReference: input.prReference ?? null,
				obrReference: input.obrReference ?? null,
				supplierId: input.supplierId,
				totalAmount,
				expectedDeliveryDate: toDateInput(input.expectedDeliveryDate),
				status: input.status ?? "Pending",
				fiscalYear: input.fiscalYear ?? null,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create supply purchase order")

		await this.db.insert(supplyPurchaseOrderLines).values(
			input.lineItems.map((line, index) => ({
				poId: created.id,
				lineNo: index + 1,
				itemDescription: line.itemDescription,
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				lineTotal: computeLineTotal(line.quantity, line.unitPrice),
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
		)

		return this.get(poNo)
	}

	async update(input: UpdateSupplyPurchaseOrderInput): Promise<SupplyPurchaseOrderRecord> {
		const [existing] = await this.db
			.select()
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Supply purchase order not found")

		const totalAmount = input.lineItems
			? computeGrandTotal(input.lineItems)
			: toNumericString(existing.totalAmount)

		await this.db
			.update(supplyPurchaseOrders)
			.set({
				prReference:
					input.prReference !== undefined ? input.prReference || null : existing.prReference,
				obrReference:
					input.obrReference !== undefined ? input.obrReference || null : existing.obrReference,
				supplierId: input.supplierId ?? existing.supplierId,
				totalAmount,
				expectedDeliveryDate:
					input.expectedDeliveryDate !== undefined
						? toDateInput(input.expectedDeliveryDate)
						: existing.expectedDeliveryDate,
				status: input.status ?? existing.status,
				fiscalYear: input.fiscalYear !== undefined ? input.fiscalYear || null : existing.fiscalYear,
				updatedAt: new Date(),
			})
			.where(eq(supplyPurchaseOrders.id, existing.id))

		if (input.lineItems) {
			await this.db
				.delete(supplyPurchaseOrderLines)
				.where(eq(supplyPurchaseOrderLines.poId, existing.id))

			if (input.lineItems.length > 0) {
				await this.db.insert(supplyPurchaseOrderLines).values(
					input.lineItems.map((line, index) => ({
						poId: existing.id,
						lineNo: index + 1,
						itemDescription: line.itemDescription,
						quantity: line.quantity,
						unitPrice: line.unitPrice,
						lineTotal: computeLineTotal(line.quantity, line.unitPrice),
						createdAt: new Date(),
						updatedAt: new Date(),
					}))
				)
			}
		}

		return this.get(input.id)
	}

	async setStatus(input: SetSupplyPurchaseOrderStatusInput): Promise<SupplyPurchaseOrderRecord> {
		const [existing] = await this.db
			.select({ id: supplyPurchaseOrders.id })
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Supply purchase order not found")

		await this.db
			.update(supplyPurchaseOrders)
			.set({ status: input.status, updatedAt: new Date() })
			.where(eq(supplyPurchaseOrders.id, existing.id))

		return this.get(input.id)
	}

	async remove(poNo: string) {
		const [existing] = await this.db
			.select({ id: supplyPurchaseOrders.id })
			.from(supplyPurchaseOrders)
			.where(eq(supplyPurchaseOrders.poNo, poNo))
			.limit(1)

		if (!existing) throw new NotFoundException("Supply purchase order not found")

		await this.db.delete(supplyPurchaseOrders).where(eq(supplyPurchaseOrders.id, existing.id))
		return { ok: true, id: poNo }
	}

	private async mapRow(
		row: typeof supplyPurchaseOrders.$inferSelect
	): Promise<SupplyPurchaseOrderRecord> {
		const [supplier] = row.supplierId
			? await this.db.select().from(suppliers).where(eq(suppliers.id, row.supplierId)).limit(1)
			: []

		const lineItems = await this.db
			.select()
			.from(supplyPurchaseOrderLines)
			.where(eq(supplyPurchaseOrderLines.poId, row.id))
			.orderBy(supplyPurchaseOrderLines.lineNo)

		return {
			id: row.poNo,
			poNo: row.poNo,
			prReference: row.prReference ?? "",
			obrReference: row.obrReference ?? "",
			supplierId: row.supplierId ?? null,
			supplierName: supplier?.name ?? "",
			totalAmount: toNumericString(row.totalAmount),
			expectedDeliveryDate: toDateOnly(row.expectedDeliveryDate),
			status: row.status as SupplyPurchaseOrderRecord["status"],
			fiscalYear: row.fiscalYear ?? "",
			lineItems: lineItems.map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				itemDescription: line.itemDescription,
				quantity: toNumericString(line.quantity),
				unitPrice: toNumericString(line.unitPrice),
				lineTotal: toNumericString(line.lineTotal),
			})),
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}
}
