import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { iiruspReportItems, iiruspReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type IiruspOutput = V1Outputs["iiruspReports"]["list"][number]
type CreateIiruspInput = V1Inputs["iiruspReports"]["create"]
type UpdateIiruspInput = V1Inputs["iiruspReports"]["update"]

function toDate(value?: string): Date | null {
	if (!value) return null
	const d = new Date(value)
	return isNaN(d.getTime()) ? null : d
}

@Injectable()
export class IiruspReportsService {
	private readonly db = createDBClient()

	async list(): Promise<IiruspOutput[]> {
		const reports = await this.db
			.select()
			.from(iiruspReports)
			.orderBy(desc(iiruspReports.createdAt))

		return Promise.all(reports.map(r => this._withItems(r)))
	}

	async get(iiruspNo: string): Promise<IiruspOutput> {
		const [report] = await this.db
			.select()
			.from(iiruspReports)
			.where(eq(iiruspReports.iiruspNo, iiruspNo))
			.limit(1)

		if (!report) throw new NotFoundException("IIRUSP record not found")
		return this._withItems(report)
	}

	async createIirusp(input: CreateIiruspInput): Promise<IiruspOutput> {
		const iiruspNo = `IIRUSP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(iiruspReports)
			.values({
				iiruspNo,
				entityName: input.entityName ?? "",
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? "",
				designation: input.designation ?? "",
				station: input.station ?? "",
				fundCluster: input.fundCluster ?? "",
				disposal: input.disposal ?? "",
				sale: input.sale ?? "",
				transfer: input.transfer ?? "",
				destruction: input.destruction ?? "",
				others: input.others ?? "",
				total: input.total ?? "0",
				appraisedValue: input.appraisedValue ?? "0",
				recordOfSalesOrNo: input.recordOfSalesOrNo ?? "",
				recordOfSalesAmount: input.recordOfSalesAmount ?? "0",
				// legacy NOT NULL columns
				propertyNo: "",
				description: "",
				condition: "",
				recommendedDisposition: "",
				committeeLead: "",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create IIRUSP record")

		if (input.items && input.items.length > 0) {
			const rows = input.items.map((item, index) => ({
				iiruspReportId: created.id,
				lineNo: index + 1,
				inventory: item.inventory ?? "",
				dateAcquired: toDate(item.dateAcquired),
				particularsArticles: item.particularsArticles ?? "",
				propertyNo: item.propertyNo ?? "",
				qty: item.qty,
				unitCost: item.unitCost,
				totalCost: item.totalCost,
				accumulatedDepreciation: item.accumulatedDepreciation,
				accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
				carryingAmount: item.carryingAmount,
				remarks: item.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(iiruspReportItems).values(rows)
		}

		return this.get(iiruspNo)
	}

	async updateIirusp(input: UpdateIiruspInput): Promise<IiruspOutput> {
		const [report] = await this.db
			.select()
			.from(iiruspReports)
			.where(eq(iiruspReports.iiruspNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("IIRUSP record not found")

		await this.db
			.update(iiruspReports)
			.set({
				entityName: input.entityName ?? report.entityName,
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? report.nameOfAccountableOfficer,
				designation: input.designation ?? report.designation,
				station: input.station ?? report.station,
				fundCluster: input.fundCluster ?? report.fundCluster,
				disposal: input.disposal ?? report.disposal,
				sale: input.sale ?? report.sale,
				transfer: input.transfer ?? report.transfer,
				destruction: input.destruction ?? report.destruction,
				others: input.others ?? report.others,
				total: input.total ?? report.total,
				appraisedValue: input.appraisedValue ?? report.appraisedValue,
				recordOfSalesOrNo: input.recordOfSalesOrNo ?? report.recordOfSalesOrNo,
				recordOfSalesAmount: input.recordOfSalesAmount ?? report.recordOfSalesAmount,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(iiruspReports.id, report.id))

		if (input.items) {
			await this.db.delete(iiruspReportItems).where(eq(iiruspReportItems.iiruspReportId, report.id))

			if (input.items.length > 0) {
				const rows = input.items.map((item, index) => ({
					iiruspReportId: report.id,
					lineNo: index + 1,
					inventory: item.inventory ?? "",
					dateAcquired: toDate(item.dateAcquired),
					particularsArticles: item.particularsArticles ?? "",
					propertyNo: item.propertyNo ?? "",
					qty: item.qty,
					unitCost: item.unitCost,
					totalCost: item.totalCost,
					accumulatedDepreciation: item.accumulatedDepreciation,
					accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
					carryingAmount: item.carryingAmount,
					remarks: item.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(iiruspReportItems).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeIirusp(iiruspNo: string) {
		const [report] = await this.db
			.select()
			.from(iiruspReports)
			.where(eq(iiruspReports.iiruspNo, iiruspNo))
			.limit(1)

		if (!report) throw new NotFoundException("IIRUSP record not found")

		await this.db.delete(iiruspReports).where(eq(iiruspReports.id, report.id))
		return { ok: true, iiruspNo }
	}

	private async _withItems(report: typeof iiruspReports.$inferSelect): Promise<IiruspOutput> {
		const items = await this.db
			.select()
			.from(iiruspReportItems)
			.where(eq(iiruspReportItems.iiruspReportId, report.id))
			.orderBy(iiruspReportItems.lineNo)

		return {
			id: report.iiruspNo,
			iiruspNo: report.iiruspNo,
			entityName: report.entityName ?? "",
			nameOfAccountableOfficer: report.nameOfAccountableOfficer ?? "",
			designation: report.designation ?? "",
			station: report.station ?? "",
			fundCluster: report.fundCluster ?? "",
			disposal: report.disposal ?? "",
			sale: report.sale ?? "",
			transfer: report.transfer ?? "",
			destruction: report.destruction ?? "",
			others: report.others ?? "",
			total: report.total ?? "0",
			appraisedValue: report.appraisedValue ?? "0",
			recordOfSalesOrNo: report.recordOfSalesOrNo ?? "",
			recordOfSalesAmount: report.recordOfSalesAmount ?? "0",
			status: report.status,
			items: items.map(item => ({
				id: item.id,
				lineNo: item.lineNo,
				inventory: item.inventory ?? "",
				dateAcquired: item.dateAcquired?.toISOString() ?? "",
				particularsArticles: item.particularsArticles ?? "",
				propertyNo: item.propertyNo ?? "",
				qty: item.qty,
				unitCost: item.unitCost,
				totalCost: item.totalCost,
				accumulatedDepreciation: item.accumulatedDepreciation,
				accumulatedImpairmentLosses: item.accumulatedImpairmentLosses,
				carryingAmount: item.carryingAmount,
				remarks: item.remarks ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
