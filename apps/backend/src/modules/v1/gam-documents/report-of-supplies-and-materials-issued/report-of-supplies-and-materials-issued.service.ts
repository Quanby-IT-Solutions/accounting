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

function asTrimmedString(value: unknown) {
	if (typeof value !== "string") return ""
	return value.trim()
}

function firstDefined(source: Record<string, unknown>, keys: string[]) {
	for (const key of keys) {
		if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
			return source[key]
		}
	}
	return undefined
}

function resolveHeaderSource(payload: Record<string, unknown>) {
	const header = payload.header
	if (header && typeof header === "object" && !Array.isArray(header)) {
		return {
			...payload,
			...(header as Record<string, unknown>),
		}
	}

	return payload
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
		const source = resolveHeaderSource(payload)
		const fallbackSource = fallback ?? {}

		const rsmiNo = asTrimmedString(firstDefined(source, ["rsmiNo", "rsmi_no"]) ?? fallbackSource.rsmiNo)
		const entityName = asTrimmedString(firstDefined(source, ["entityName", "entity_name"]) ?? fallbackSource.entityName)
		const serialNo = asTrimmedString(firstDefined(source, ["serialNo", "serial_no"]) ?? fallbackSource.serialNo)
		const reportDate = firstDefined(source, ["reportDate", "report_date"]) ?? fallbackSource.reportDate

		const fundCluster = asTrimmedString(firstDefined(source, ["fundCluster", "fund_cluster"]) ?? fallbackSource.fundCluster)
		const status = asTrimmedString(firstDefined(source, ["status"]) ?? fallbackSource.status)

		const supplyCustodianName = asTrimmedString(
			firstDefined(source, ["supplyCustodianName", "supply_custodian_name", "supplyCustodian"]) ?? fallbackSource.supplyCustodianName,
		)
		const accountingStaffName = asTrimmedString(
			firstDefined(source, ["accountingStaffName", "accounting_staff_name", "designatedAccountingStaff"]) ?? fallbackSource.accountingStaffName,
		)

		const totalIssuedQty =
			firstDefined(source, ["totalIssuedQty", "total_issued_qty"]) ?? fallbackSource.totalIssuedQty ?? "0"
		const totalIssuedValue =
			firstDefined(source, ["totalIssuedValue", "total_issued_value"]) ?? fallbackSource.totalIssuedValue ?? "0"

		const incomingPeriod = asTrimmedString(firstDefined(source, ["period", "periodCovered", "period_covered"]))
		const fallbackPeriod = asStringOrEmpty(fallbackSource.period)
		const periodFromReportDate = derivePeriodFromReportDate(reportDate)

		const incomingOffice = asTrimmedString(firstDefined(source, ["office", "officeName", "office_name"]))
		const fallbackOffice = asStringOrEmpty(fallbackSource.office)
		const officeFromEntity = entityName || asStringOrEmpty(fallbackSource.entityName)

		const incomingItemCategory = asTrimmedString(firstDefined(source, ["itemCategory", "item_category", "category"]))
		const fallbackItemCategory = asStringOrEmpty(fallbackSource.itemCategory)

		return {
			rsmiNo,
			entityName: entityName || null,
			serialNo: serialNo || null,
			reportDate: reportDate ?? null,
			period: incomingPeriod || fallbackPeriod || periodFromReportDate || "N/A",
			office: incomingOffice || fallbackOffice || officeFromEntity || "N/A",
			itemCategory: incomingItemCategory || fallbackItemCategory || "General",
			totalIssuedQty,
			totalIssuedValue,
			fundCluster: fundCluster || null,
			status: status || "Draft",
			supplyCustodianName: supplyCustodianName || null,
			accountingStaffName: accountingStaffName || null,
			createdById: firstDefined(source, ["createdById", "created_by_id"]) ?? fallbackSource.createdById ?? null,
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
				const [updatedExisting] = await this.db
					.update(reportOfSuppliesAndMaterialsIssued)
					.set({
						...(normalized as any),
						updatedAt: new Date(),
					})
					.where(eq(reportOfSuppliesAndMaterialsIssued.id, existing.id))
					.returning()

				return updatedExisting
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
