import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	reportOfSuppliesAndMaterialsIssued,
	rsmiLines,
	rsmiRecapitulationAccountingRows,
	rsmiRecapitulationSupplyRows,
} from "@repo/db/schema"

function asStringOrEmpty(value: unknown) {
	return typeof value === "string" ? value : ""
}

function derivePeriodFromReportDate(value: unknown) {
	if (!value) return ""
	const parsed = new Date(value as string)
	if (Number.isNaN(parsed.getTime())) return ""
	const year = parsed.getFullYear()
	const month = String(parsed.getMonth() + 1).padStart(2, "0")
	return `${year}-${month}`
}

@Injectable()
export class ReportOfSuppliesAndMaterialsIssuedService {
	private readonly db = createDBClient()

	private normalizeHeaderPayload(payload: Record<string, unknown>, fallback?: Record<string, unknown>) {
		const source = payload as Record<string, unknown>
		const fallbackSource = fallback ?? {}

		const incomingPeriod = asStringOrEmpty(source.period)
		const fallbackPeriod = asStringOrEmpty(fallbackSource.period)
		const periodFromReportDate = derivePeriodFromReportDate(source.reportDate ?? fallbackSource.reportDate)

		const incomingOffice = asStringOrEmpty(source.office)
		const fallbackOffice = asStringOrEmpty(fallbackSource.office)
		const officeFromEntity = asStringOrEmpty(source.entityName ?? fallbackSource.entityName)

		const incomingItemCategory = asStringOrEmpty(source.itemCategory)
		const fallbackItemCategory = asStringOrEmpty(fallbackSource.itemCategory)

		return {
			...source,
			period: incomingPeriod || fallbackPeriod || periodFromReportDate || "N/A",
			office: incomingOffice || fallbackOffice || officeFromEntity || "N/A",
			itemCategory: incomingItemCategory || fallbackItemCategory || "General",
		}
	}

	async list() {
		return this.db.select().from(reportOfSuppliesAndMaterialsIssued).orderBy(desc(reportOfSuppliesAndMaterialsIssued.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(reportOfSuppliesAndMaterialsIssued).where(eq(reportOfSuppliesAndMaterialsIssued.id, id)).limit(1)
		if (!row) throw new NotFoundException("ReportOfSuppliesAndMaterialsIssued record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const normalized = this.normalizeHeaderPayload(payload)

		if (normalized.rsmiNo) {
			const [existing] = await this.db
				.select()
				.from(reportOfSuppliesAndMaterialsIssued)
				.where(eq(reportOfSuppliesAndMaterialsIssued.rsmiNo, String(normalized.rsmiNo)))
				.limit(1)

			if (existing) {
				// If it already exists, we might want to return the existing one or throw an error.
				// Based on the frontend logic, it seems it expects a new creation.
				// Let's throw a conflict error if it's already there to prevent duplicates via API.
				// But to be safe and "auto-fix" for the user who might have hit submit twice:
				return existing
			}
		}

		const [created] = await this.db
			.insert(reportOfSuppliesAndMaterialsIssued)
			.values({
				...(normalized as any),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async update(id: number, payload: Record<string, unknown>) {
		const current = await this.get(id)
		const normalized = this.normalizeHeaderPayload(payload, current as unknown as Record<string, unknown>)

		const [updated] = await this.db
			.update(reportOfSuppliesAndMaterialsIssued)
			.set({
				...(normalized as any),
				updatedAt: new Date(),
			})
			.where(eq(reportOfSuppliesAndMaterialsIssued.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(reportOfSuppliesAndMaterialsIssued).where(eq(reportOfSuppliesAndMaterialsIssued.id, id))
		return { ok: true, id }
	}

	async listLines(rsmiId: number) {
		await this.get(rsmiId)
		return this.db
			.select()
			.from(rsmiLines)
			.where(eq(rsmiLines.rsmiId, rsmiId))
			.orderBy(desc(rsmiLines.lineNo), desc(rsmiLines.createdAt))
	}

	async getLine(id: number) {
		const [row] = await this.db.select().from(rsmiLines).where(eq(rsmiLines.id, id)).limit(1)
		if (!row) throw new NotFoundException("RSMI line not found")
		return row
	}

	async createLine(rsmiId: number, payload: Record<string, unknown>) {
		await this.get(rsmiId)

		const [created] = await this.db
			.insert(rsmiLines)
			.values({
				...(payload as any),
				rsmiId,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async updateLine(id: number, payload: Record<string, unknown>) {
		await this.getLine(id)

		const [updated] = await this.db
			.update(rsmiLines)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rsmiLines.id, id))
			.returning()

		return updated
	}

	async removeLine(id: number) {
		await this.getLine(id)
		await this.db.delete(rsmiLines).where(eq(rsmiLines.id, id))
		return { ok: true, id }
	}

	async listRecapitulationSupplyRows(rsmiId: number) {
		await this.get(rsmiId)
		return this.db
			.select()
			.from(rsmiRecapitulationSupplyRows)
			.where(eq(rsmiRecapitulationSupplyRows.rsmiId, rsmiId))
			.orderBy(desc(rsmiRecapitulationSupplyRows.lineNo), desc(rsmiRecapitulationSupplyRows.createdAt))
	}

	async getRecapitulationSupplyRow(id: number) {
		const [row] = await this.db.select().from(rsmiRecapitulationSupplyRows).where(eq(rsmiRecapitulationSupplyRows.id, id)).limit(1)
		if (!row) throw new NotFoundException("RSMI recapitulation supply row not found")
		return row
	}

	async createRecapitulationSupplyRow(rsmiId: number, payload: Record<string, unknown>) {
		await this.get(rsmiId)

		const [created] = await this.db
			.insert(rsmiRecapitulationSupplyRows)
			.values({
				...(payload as any),
				rsmiId,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async updateRecapitulationSupplyRow(id: number, payload: Record<string, unknown>) {
		await this.getRecapitulationSupplyRow(id)

		const [updated] = await this.db
			.update(rsmiRecapitulationSupplyRows)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rsmiRecapitulationSupplyRows.id, id))
			.returning()

		return updated
	}

	async removeRecapitulationSupplyRow(id: number) {
		await this.getRecapitulationSupplyRow(id)
		await this.db.delete(rsmiRecapitulationSupplyRows).where(eq(rsmiRecapitulationSupplyRows.id, id))
		return { ok: true, id }
	}

	async listRecapitulationAccountingRows(rsmiId: number) {
		await this.get(rsmiId)
		return this.db
			.select()
			.from(rsmiRecapitulationAccountingRows)
			.where(eq(rsmiRecapitulationAccountingRows.rsmiId, rsmiId))
			.orderBy(desc(rsmiRecapitulationAccountingRows.lineNo), desc(rsmiRecapitulationAccountingRows.createdAt))
	}

	async getRecapitulationAccountingRow(id: number) {
		const [row] = await this.db.select().from(rsmiRecapitulationAccountingRows).where(eq(rsmiRecapitulationAccountingRows.id, id)).limit(1)
		if (!row) throw new NotFoundException("RSMI recapitulation accounting row not found")
		return row
	}

	async createRecapitulationAccountingRow(rsmiId: number, payload: Record<string, unknown>) {
		await this.get(rsmiId)

		const [created] = await this.db
			.insert(rsmiRecapitulationAccountingRows)
			.values({
				...(payload as any),
				rsmiId,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async updateRecapitulationAccountingRow(id: number, payload: Record<string, unknown>) {
		await this.getRecapitulationAccountingRow(id)

		const [updated] = await this.db
			.update(rsmiRecapitulationAccountingRows)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rsmiRecapitulationAccountingRows.id, id))
			.returning()

		return updated
	}

	async removeRecapitulationAccountingRow(id: number) {
		await this.getRecapitulationAccountingRow(id)
		await this.db.delete(rsmiRecapitulationAccountingRows).where(eq(rsmiRecapitulationAccountingRows.id, id))
		return { ok: true, id }
	}
}
