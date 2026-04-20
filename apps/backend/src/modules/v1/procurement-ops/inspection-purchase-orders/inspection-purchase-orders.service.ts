import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { inspectionPurchaseOrders, suppliers, supplyPurchaseOrders } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type InspectionPurchaseOrderRecord = V1Outputs["inspectionPurchaseOrders"]["list"][number]
type ListInspectionPurchaseOrdersInput = V1Inputs["inspectionPurchaseOrders"]["list"]
type CreateInspectionPurchaseOrderInput = V1Inputs["inspectionPurchaseOrders"]["create"]
type UpdateInspectionPurchaseOrderInput = V1Inputs["inspectionPurchaseOrders"]["update"]
type SetInspectionPurchaseOrderStatusInput = V1Inputs["inspectionPurchaseOrders"]["setStatus"]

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

@Injectable()
export class InspectionPurchaseOrdersService {
	private readonly db = createDBClient()

	async list(
		filters?: ListInspectionPurchaseOrdersInput
	): Promise<InspectionPurchaseOrderRecord[]> {
		const rows = await this.db
			.select()
			.from(inspectionPurchaseOrders)
			.orderBy(desc(inspectionPurchaseOrders.createdAt))

		const records = await Promise.all(rows.map(row => this.mapRow(row)))
		return records.filter(record => {
			if (filters?.status && record.status !== filters.status) return false
			if (filters?.supplyPoNo && record.supplyPoNo !== filters.supplyPoNo) return false
			if (filters?.search?.trim()) {
				const needle = filters.search.toLowerCase()
				const haystack =
					`${record.inspectionPoNo} ${record.supplyPoNo} ${record.supplierName} ${record.inspectorName} ${record.findings}`.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async get(inspectionPoNo: string): Promise<InspectionPurchaseOrderRecord> {
		const [row] = await this.db
			.select()
			.from(inspectionPurchaseOrders)
			.where(eq(inspectionPurchaseOrders.inspectionPoNo, inspectionPoNo))
			.limit(1)

		if (!row) throw new NotFoundException("Inspection purchase order not found")
		return this.mapRow(row)
	}

	async create(input: CreateInspectionPurchaseOrderInput): Promise<InspectionPurchaseOrderRecord> {
		const supplyPo = await this.getSupplyPurchaseOrder(input.supplyPoNo)
		const inspectionPoNo = `IPO-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		await this.db.insert(inspectionPurchaseOrders).values({
			inspectionPoNo,
			supplyPoId: supplyPo.id,
			inspectorName: input.inspectorName ?? null,
			inspectionDate: toDateInput(input.inspectionDate),
			findings: input.findings ?? null,
			status: input.status ?? "Pending Inspection",
			createdAt: new Date(),
			updatedAt: new Date(),
		})

		return this.get(inspectionPoNo)
	}

	async update(input: UpdateInspectionPurchaseOrderInput): Promise<InspectionPurchaseOrderRecord> {
		const [existing] = await this.db
			.select()
			.from(inspectionPurchaseOrders)
			.where(eq(inspectionPurchaseOrders.inspectionPoNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Inspection purchase order not found")

		const supplyPo = input.supplyPoNo
			? await this.getSupplyPurchaseOrder(input.supplyPoNo)
			: await this.getSupplyPurchaseOrderById(existing.supplyPoId)

		await this.db
			.update(inspectionPurchaseOrders)
			.set({
				supplyPoId: supplyPo.id,
				inspectorName:
					input.inspectorName !== undefined ? input.inspectorName || null : existing.inspectorName,
				inspectionDate:
					input.inspectionDate !== undefined
						? toDateInput(input.inspectionDate)
						: existing.inspectionDate,
				findings: input.findings !== undefined ? input.findings || null : existing.findings,
				status: input.status ?? existing.status,
				updatedAt: new Date(),
			})
			.where(eq(inspectionPurchaseOrders.id, existing.id))

		return this.get(input.id)
	}

	async setStatus(
		input: SetInspectionPurchaseOrderStatusInput
	): Promise<InspectionPurchaseOrderRecord> {
		const [existing] = await this.db
			.select({ id: inspectionPurchaseOrders.id })
			.from(inspectionPurchaseOrders)
			.where(eq(inspectionPurchaseOrders.inspectionPoNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Inspection purchase order not found")

		await this.db
			.update(inspectionPurchaseOrders)
			.set({ status: input.status, updatedAt: new Date() })
			.where(eq(inspectionPurchaseOrders.id, existing.id))

		return this.get(input.id)
	}

	async remove(inspectionPoNo: string) {
		const [existing] = await this.db
			.select({ id: inspectionPurchaseOrders.id })
			.from(inspectionPurchaseOrders)
			.where(eq(inspectionPurchaseOrders.inspectionPoNo, inspectionPoNo))
			.limit(1)

		if (!existing) throw new NotFoundException("Inspection purchase order not found")

		await this.db
			.delete(inspectionPurchaseOrders)
			.where(eq(inspectionPurchaseOrders.id, existing.id))
		return { ok: true, id: inspectionPoNo }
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

	private async mapRow(
		row: typeof inspectionPurchaseOrders.$inferSelect
	): Promise<InspectionPurchaseOrderRecord> {
		const supplyPo = await this.getSupplyPurchaseOrderById(row.supplyPoId)
		const [supplier] = supplyPo.supplierId
			? await this.db.select().from(suppliers).where(eq(suppliers.id, supplyPo.supplierId)).limit(1)
			: []

		return {
			id: row.inspectionPoNo,
			inspectionPoNo: row.inspectionPoNo,
			supplyPoNo: supplyPo.poNo,
			supplierName: supplier?.name ?? "",
			inspectorName: row.inspectorName ?? "",
			inspectionDate: toDateOnly(row.inspectionDate),
			findings: row.findings ?? "",
			status: row.status as InspectionPurchaseOrderRecord["status"],
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}
}
