import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { departments, obligationRequests } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ObligationRequestRecord = V1Outputs["obligationRequests"]["list"][number]
type ListObligationRequestsInput = V1Inputs["obligationRequests"]["list"]
type CreateObligationRequestInput = V1Inputs["obligationRequests"]["create"]
type UpdateObligationRequestInput = V1Inputs["obligationRequests"]["update"]
type SetObligationRequestStatusInput = V1Inputs["obligationRequests"]["setStatus"]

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

function toAmount(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

@Injectable()
export class ObligationRequestsService {
	private readonly db = createDBClient()

	async list(filters?: ListObligationRequestsInput): Promise<ObligationRequestRecord[]> {
		const rows = await this.db
			.select()
			.from(obligationRequests)
			.orderBy(desc(obligationRequests.createdAt))

		const records = await Promise.all(rows.map(row => this.mapRow(row)))
		return records.filter(record => {
			if (filters?.status && record.status !== filters.status) return false
			if (filters?.departmentId && record.departmentId !== filters.departmentId) return false
			if (filters?.search?.trim()) {
				const needle = filters.search.toLowerCase()
				const haystack =
					`${record.obrNo} ${record.prReference} ${record.department} ${record.purpose}`.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async get(obrNo: string): Promise<ObligationRequestRecord> {
		const [row] = await this.db
			.select()
			.from(obligationRequests)
			.where(eq(obligationRequests.obrNo, obrNo))
			.limit(1)

		if (!row) throw new NotFoundException("Obligation request not found")
		return this.mapRow(row)
	}

	async create(input: CreateObligationRequestInput): Promise<ObligationRequestRecord> {
		const obrNo = `OBR-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		await this.db.insert(obligationRequests).values({
			obrNo,
			prReference: input.prReference ?? null,
			departmentId: input.departmentId ?? null,
			purpose: input.purpose,
			amount: input.amount,
			requiredDate: toDateInput(input.requiredDate),
			status: input.status ?? "Draft",
			fiscalYear: input.fiscalYear ?? null,
			createdById: input.createdById ?? null,
			createdAt: new Date(),
			updatedAt: new Date(),
		})

		return this.get(obrNo)
	}

	async update(input: UpdateObligationRequestInput): Promise<ObligationRequestRecord> {
		const [existing] = await this.db
			.select()
			.from(obligationRequests)
			.where(eq(obligationRequests.obrNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Obligation request not found")

		await this.db
			.update(obligationRequests)
			.set({
				prReference:
					input.prReference !== undefined ? input.prReference || null : existing.prReference,
				departmentId:
					input.departmentId !== undefined ? input.departmentId || null : existing.departmentId,
				purpose: input.purpose ?? existing.purpose,
				amount: input.amount ?? existing.amount,
				requiredDate:
					input.requiredDate !== undefined
						? toDateInput(input.requiredDate)
						: existing.requiredDate,
				status: input.status ?? existing.status,
				fiscalYear: input.fiscalYear !== undefined ? input.fiscalYear || null : existing.fiscalYear,
				createdById:
					input.createdById !== undefined ? input.createdById || null : existing.createdById,
				updatedAt: new Date(),
			})
			.where(eq(obligationRequests.id, existing.id))

		return this.get(input.id)
	}

	async setStatus(input: SetObligationRequestStatusInput): Promise<ObligationRequestRecord> {
		const [existing] = await this.db
			.select({ id: obligationRequests.id })
			.from(obligationRequests)
			.where(eq(obligationRequests.obrNo, input.id))
			.limit(1)

		if (!existing) throw new NotFoundException("Obligation request not found")

		await this.db
			.update(obligationRequests)
			.set({ status: input.status, updatedAt: new Date() })
			.where(eq(obligationRequests.id, existing.id))

		return this.get(input.id)
	}

	async remove(obrNo: string) {
		const [existing] = await this.db
			.select({ id: obligationRequests.id })
			.from(obligationRequests)
			.where(eq(obligationRequests.obrNo, obrNo))
			.limit(1)

		if (!existing) throw new NotFoundException("Obligation request not found")

		await this.db.delete(obligationRequests).where(eq(obligationRequests.id, existing.id))
		return { ok: true, id: obrNo }
	}

	private async mapRow(
		row: typeof obligationRequests.$inferSelect
	): Promise<ObligationRequestRecord> {
		const [department] = row.departmentId
			? await this.db
					.select()
					.from(departments)
					.where(eq(departments.id, row.departmentId))
					.limit(1)
			: []

		return {
			id: row.obrNo,
			obrNo: row.obrNo,
			prReference: row.prReference ?? "",
			departmentId: row.departmentId ?? "",
			department: department?.name ?? "",
			purpose: row.purpose,
			amount: toAmount(row.amount),
			requiredDate: toDateOnly(row.requiredDate),
			status: row.status as ObligationRequestRecord["status"],
			fiscalYear: row.fiscalYear ?? "",
			createdById: row.createdById ?? "",
			createdAt: toTimestamp(row.createdAt),
			updatedAt: toTimestamp(row.updatedAt),
		}
	}
}
