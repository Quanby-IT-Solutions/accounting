import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { items, ppelcEntries, ppelcReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type PpelcReportOutput = V1Outputs["ppelcReports"]["list"][number]
type CreatePpelcReportInput = V1Inputs["ppelcReports"]["create"]
type UpdatePpelcReportInput = V1Inputs["ppelcReports"]["update"]

@Injectable()
export class PpelcReportsService {
	private readonly db = createDBClient()

	private async resolveInventoryItemId(itemCode: unknown): Promise<number | null> {
		if (typeof itemCode !== "string" || itemCode.trim().length === 0) return null
		const [catalogItem] = await this.db
			.select({ id: items.id })
			.from(items)
			.where(eq(items.stockNo, itemCode.trim()))
			.limit(1)
		return catalogItem?.id ?? null
	}

	async list(): Promise<PpelcReportOutput[]> {
		try {
			const reports = await this.db
				.select()
				.from(ppelcReports)
				.orderBy(desc(ppelcReports.createdAt))

			const reportsWithEntries = await Promise.all(
				reports.map(async report => {
					let entries: any[] = []
					try {
						entries = await this.db
							.select()
							.from(ppelcEntries)
							.where(eq(ppelcEntries.ppelcId, report.id))
							.orderBy(ppelcEntries.lineNo)
					} catch {
						// Table might not exist yet
					}

					return this.transformReport(report, entries)
				})
			)

			return reportsWithEntries
		} catch (error) {
			console.error("Error in list:", error)
			return []
		}
	}

	async get(id: string): Promise<PpelcReportOutput> {
		const [report] = await this.db
			.select()
			.from(ppelcReports)
			.where(eq(ppelcReports.ppelcNo, id))
			.limit(1)
		if (!report) throw new NotFoundException("PpelcReports record not found")

		let entries: any[] = []
		try {
			entries = await this.db
				.select()
				.from(ppelcEntries)
				.where(eq(ppelcEntries.ppelcId, report.id))
				.orderBy(ppelcEntries.lineNo)
		} catch {
			// Table might not exist yet
		}

		return this.transformReport(report, entries)
	}

	private transformReport(
		report: typeof ppelcReports.$inferSelect,
		entries: any[]
	): PpelcReportOutput {
		return {
			id: report.ppelcNo,
			values: {
				entityName: report.entityName ?? "",
				fundCluster: report.fundCluster ?? "",
				propertyPlantEquipment: report.propertyPlantEquipment ?? "",
				description: report.description ?? "",
				objectAccountCode: report.objectAccountCode ?? "",
				estimatedUsefulLife: report.estimatedUsefulLife ?? "",
				rateOfDepreciation: report.rateOfDepreciation ?? "",
				period: report.period ?? "",
				assetClass: report.assetClass ?? "",
				beginningBalance: report.beginningBalance ?? "",
				additions: report.additions ?? "",
				deductions: report.deductions ?? "",
				endingBalance: report.endingBalance ?? "",
			},
			tableRows: entries.map((entry: any) => ({
				entryDate: entry.entryDate?.toISOString().split("T")[0] ?? "",
				reference: entry.reference ?? "",
				qty: entry.qty ?? "",
				receiptQty: entry.receiptQty ?? "",
				unitCost: entry.unitCost ?? "",
				totalCost: entry.totalCost ?? "",
				accumulatedDepreciation: entry.accumulatedDepreciation ?? "",
				accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "",
				adjustmentsIssuesTransfer: entry.adjustmentsIssuesTransfer ?? "",
				adjustedCost: entry.adjustedCost ?? "",
				repairHistory: entry.repairHistory ?? "",
				natureOfRepair: entry.natureOfRepair ?? "",
				amount: entry.amount ?? "",
			})),
			status: report.status ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
			updatedBy: "",
		}
	}

	async create(payload: CreatePpelcReportInput): Promise<PpelcReportOutput> {
		const ppelcNo = `PPELC-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`
		const values = payload.values ?? {}
		const tableRows = payload.tableRows
		const rawInventoryItemId = (payload as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: await this.resolveInventoryItemId(values.objectAccountCode)

		const [created] = await this.db
			.insert(ppelcReports)
			.values({
				ppelcNo,
				inventoryItemId,
				entityName: values.entityName ?? "",
				fundCluster: values.fundCluster ?? "",
				propertyPlantEquipment: values.propertyPlantEquipment ?? "",
				description: values.description ?? "",
				objectAccountCode: values.objectAccountCode ?? "",
				estimatedUsefulLife: values.estimatedUsefulLife ?? "",
				rateOfDepreciation: values.rateOfDepreciation ?? "",
				period: values.period ?? "Q1",
				assetClass: values.assetClass ?? "Buildings",
				beginningBalance: values.beginningBalance ?? "0",
				additions: values.additions ?? "0",
				deductions: values.deductions ?? "0",
				endingBalance: values.endingBalance ?? "0",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) {
			throw new Error("Failed to create PPELC report")
		}

		if (tableRows && tableRows.length > 0) {
			const entries = tableRows.map((entry, index) => ({
				ppelcId: created.id,
				lineNo: index + 1,
				entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
				reference: entry.reference ?? "",
				qty: entry.qty ?? "",
				receiptQty: entry.receiptQty ?? "",
				unitCost: entry.unitCost ?? "",
				totalCost: entry.totalCost ?? "",
				accumulatedDepreciation: entry.accumulatedDepreciation ?? "",
				accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "",
				adjustmentsIssuesTransfer: entry.adjustmentsIssuesTransfer ?? "",
				adjustedCost: entry.adjustedCost ?? "",
				repairHistory: entry.repairHistory ?? "",
				natureOfRepair: entry.natureOfRepair ?? "",
				amount: entry.amount ?? "",
			}))

			await this.db.insert(ppelcEntries).values(entries)
		}

		return this.get(ppelcNo)
	}

	async update(input: UpdatePpelcReportInput): Promise<PpelcReportOutput> {
		const ppelcNo = input.id
		const [existing] = await this.db
			.select()
			.from(ppelcReports)
			.where(eq(ppelcReports.ppelcNo, ppelcNo))
			.limit(1)

		if (!existing) {
			throw new NotFoundException("PpelcReports record not found")
		}

		const values = input.values ?? {}
		const tableRows = input.tableRows
		const rawInventoryItemId = (input as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: values.objectAccountCode !== undefined
					? await this.resolveInventoryItemId(values.objectAccountCode)
					: existing.inventoryItemId ?? null

		await this.db
			.update(ppelcReports)
			.set({
				inventoryItemId,
				entityName: values.entityName ?? existing.entityName,
				fundCluster: values.fundCluster ?? existing.fundCluster,
				propertyPlantEquipment: values.propertyPlantEquipment ?? existing.propertyPlantEquipment,
				description: values.description ?? existing.description,
				objectAccountCode: values.objectAccountCode ?? existing.objectAccountCode,
				estimatedUsefulLife: values.estimatedUsefulLife ?? existing.estimatedUsefulLife,
				rateOfDepreciation: values.rateOfDepreciation ?? existing.rateOfDepreciation,
				period: values.period ?? existing.period,
				assetClass: values.assetClass ?? existing.assetClass,
				beginningBalance: values.beginningBalance ?? existing.beginningBalance,
				additions: values.additions ?? existing.additions,
				deductions: values.deductions ?? existing.deductions,
				endingBalance: values.endingBalance ?? existing.endingBalance,
				status: input.status ?? existing.status,
				updatedAt: new Date(),
			})
			.where(eq(ppelcReports.id, existing.id))

		if (tableRows) {
			await this.db.delete(ppelcEntries).where(eq(ppelcEntries.ppelcId, existing.id))

			if (tableRows.length > 0) {
				const entries = tableRows.map((entry, index) => ({
					ppelcId: existing.id,
					lineNo: index + 1,
					entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
					reference: entry.reference ?? "",
					qty: entry.qty ?? "",
					receiptQty: entry.receiptQty ?? "",
					unitCost: entry.unitCost ?? "",
					totalCost: entry.totalCost ?? "",
					accumulatedDepreciation: entry.accumulatedDepreciation ?? "",
					accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "",
					adjustmentsIssuesTransfer: entry.adjustmentsIssuesTransfer ?? "",
					adjustedCost: entry.adjustedCost ?? "",
					repairHistory: entry.repairHistory ?? "",
					natureOfRepair: entry.natureOfRepair ?? "",
					amount: entry.amount ?? "",
				}))

				await this.db.insert(ppelcEntries).values(entries)
			}
		}

		return this.get(ppelcNo)
	}

	async remove(ppelcNo: string) {
		const [existing] = await this.db
			.select()
			.from(ppelcReports)
			.where(eq(ppelcReports.ppelcNo, ppelcNo))
			.limit(1)

		if (!existing) {
			throw new NotFoundException("PpelcReports record not found")
		}

		await this.db.delete(ppelcReports).where(eq(ppelcReports.id, existing.id))
		return { ok: true, ppelcNo }
	}
}
