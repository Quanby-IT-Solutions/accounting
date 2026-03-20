import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { items, splcEntries, splcReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SplcOutput = V1Outputs["splcReports"]["list"][number]
type CreateSplcInput = V1Inputs["splcReports"]["create"]
type UpdateSplcInput = V1Inputs["splcReports"]["update"]

@Injectable()
export class SplcReportsService {
	private readonly db = createDBClient()

	private async resolveInventoryItemId(propertyNo: unknown): Promise<number | null> {
		if (typeof propertyNo !== "string" || propertyNo.trim().length === 0) return null
		const [catalogItem] = await this.db
			.select({ id: items.id })
			.from(items)
			.where(eq(items.stockNo, propertyNo.trim()))
			.limit(1)
		return catalogItem?.id ?? null
	}

	async list(): Promise<SplcOutput[]> {
		const reports = await this.db
			.select()
			.from(splcReports)
			.orderBy(desc(splcReports.createdAt))

		return Promise.all(reports.map(r => this._withEntries(r)))
	}

	async get(splcNo: string): Promise<SplcOutput> {
		const [report] = await this.db
			.select()
			.from(splcReports)
			.where(eq(splcReports.splcNo, splcNo))
			.limit(1)

		if (!report) throw new NotFoundException("SPLC record not found")
		return this._withEntries(report)
	}

	async createSplc(input: CreateSplcInput): Promise<SplcOutput> {
		const splcNo = `SPLC-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`
		const rawInventoryItemId = (input as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: await this.resolveInventoryItemId(input.propertyNo)

		const [created] = await this.db
			.insert(splcReports)
			.values({
				splcNo,
				inventoryItemId,
				entityName: input.entityName ?? "",
				fundCluster: input.fundCluster ?? "",
				semiExpendableProperty: input.semiExpendableProperty ?? "",
				uacsObjectCode: input.uacsObjectCode ?? "",
				repairHistory: input.repairHistory ?? "",
				propertyNo: input.propertyNo ?? "",
				description: input.description ?? "",
				location: input.location ?? "",
				custodian: input.custodian ?? "",
				acquisitionCost: input.acquisitionCost ?? "0",
				accumulatedDepreciation: input.accumulatedDepreciation ?? "0",
				bookValue: input.bookValue ?? "0",
				status: input.status ?? "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create SPLC record")

		if (input.entries && input.entries.length > 0) {
			const rows = input.entries.map((entry, index) => ({
				splcId: created.id,
				lineNo: index + 1,
				entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
				reference: entry.reference ?? "",
				receiptQty: entry.receiptQty ?? "0",
				unitCost: entry.unitCost ?? "0",
				totalCost: entry.totalCost ?? "0",
				issuesTransfersAdjustments: entry.issuesTransfersAdjustments ?? "",
				accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "0",
				adjustedCost: entry.adjustedCost ?? "0",
				natureOfRepair: entry.natureOfRepair ?? "",
				amount: entry.amount ?? "0",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(splcEntries).values(rows)
		}

		return this.get(splcNo)
	}

	async updateSplc(input: UpdateSplcInput): Promise<SplcOutput> {
		const [report] = await this.db
			.select()
			.from(splcReports)
			.where(eq(splcReports.splcNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("SPLC record not found")
		const rawInventoryItemId = (input as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: input.propertyNo !== undefined
					? await this.resolveInventoryItemId(input.propertyNo)
					: report.inventoryItemId ?? null

		await this.db
			.update(splcReports)
			.set({
				inventoryItemId,
				entityName: input.entityName ?? report.entityName,
				fundCluster: input.fundCluster ?? report.fundCluster,
				semiExpendableProperty: input.semiExpendableProperty ?? report.semiExpendableProperty,
				uacsObjectCode: input.uacsObjectCode ?? report.uacsObjectCode,
				repairHistory: input.repairHistory ?? report.repairHistory,
				propertyNo: input.propertyNo ?? report.propertyNo,
				description: input.description ?? report.description,
				location: input.location ?? report.location,
				custodian: input.custodian ?? report.custodian,
				acquisitionCost: input.acquisitionCost ?? report.acquisitionCost,
				accumulatedDepreciation: input.accumulatedDepreciation ?? report.accumulatedDepreciation,
				bookValue: input.bookValue ?? report.bookValue,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(splcReports.id, report.id))

		if (input.entries) {
			await this.db.delete(splcEntries).where(eq(splcEntries.splcId, report.id))

			if (input.entries.length > 0) {
				const rows = input.entries.map((entry, index) => ({
					splcId: report.id,
					lineNo: index + 1,
					entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
					reference: entry.reference ?? "",
					receiptQty: entry.receiptQty ?? "0",
					unitCost: entry.unitCost ?? "0",
					totalCost: entry.totalCost ?? "0",
					issuesTransfersAdjustments: entry.issuesTransfersAdjustments ?? "",
					accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "0",
					adjustedCost: entry.adjustedCost ?? "0",
					natureOfRepair: entry.natureOfRepair ?? "",
					amount: entry.amount ?? "0",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(splcEntries).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeSplc(splcNo: string) {
		const [report] = await this.db
			.select()
			.from(splcReports)
			.where(eq(splcReports.splcNo, splcNo))
			.limit(1)

		if (!report) throw new NotFoundException("SPLC record not found")

		await this.db.delete(splcReports).where(eq(splcReports.id, report.id))
		return { ok: true, splcNo }
	}

	private async _withEntries(report: typeof splcReports.$inferSelect): Promise<SplcOutput> {
		const entries = await this.db
			.select()
			.from(splcEntries)
			.where(eq(splcEntries.splcId, report.id))
			.orderBy(splcEntries.lineNo)

		return {
			id: report.splcNo,
			splcNo: report.splcNo,
			entityName: report.entityName ?? "",
			fundCluster: report.fundCluster ?? "",
			semiExpendableProperty: report.semiExpendableProperty ?? "",
			uacsObjectCode: report.uacsObjectCode ?? "",
			repairHistory: report.repairHistory ?? "",
			propertyNo: report.propertyNo,
			description: report.description,
			location: report.location,
			custodian: report.custodian,
			acquisitionCost: report.acquisitionCost,
			accumulatedDepreciation: report.accumulatedDepreciation,
			bookValue: report.bookValue,
			status: report.status,
			entries: entries.map(entry => ({
				id: entry.id,
				lineNo: entry.lineNo,
				entryDate: entry.entryDate?.toISOString() ?? "",
				reference: entry.reference ?? "",
				receiptQty: entry.receiptQty,
				unitCost: entry.unitCost,
				totalCost: entry.totalCost,
				issuesTransfersAdjustments: entry.issuesTransfersAdjustments ?? "",
				accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses,
				adjustedCost: entry.adjustedCost,
				natureOfRepair: entry.natureOfRepair ?? "",
				amount: entry.amount,
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
