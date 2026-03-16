import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { itrReportItems, itrReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ItrOutput = V1Outputs["itrReports"]["list"][number]
type CreateItrInput = V1Inputs["itrReports"]["create"]
type UpdateItrInput = V1Inputs["itrReports"]["update"]

@Injectable()
export class ItrReportsService {
	private readonly db = createDBClient()

	async list(): Promise<ItrOutput[]> {
		const reports = await this.db
			.select()
			.from(itrReports)
			.orderBy(desc(itrReports.createdAt))

		return Promise.all(reports.map(r => this._withItems(r)))
	}

	async get(itrNo: string): Promise<ItrOutput> {
		const [report] = await this.db
			.select()
			.from(itrReports)
			.where(eq(itrReports.itrNo, itrNo))
			.limit(1)

		if (!report) throw new NotFoundException("ITR record not found")
		return this._withItems(report)
	}

	async createItr(input: CreateItrInput): Promise<ItrOutput> {
		const itrNo = `ITR-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(itrReports)
			.values({
				itrNo,
				entityName: input.entityName ?? "",
				fundCluster: input.fundCluster ?? "",
				fromAccountableOfficerAgencyFundCluster: input.fromAccountableOfficer ?? "",
				toAccountableOfficerAgencyFundCluster: input.toAccountableOfficer ?? "",
				transferDate: input.transferDate ? new Date(input.transferDate) : null,
				transferType: input.transferType ?? "",
				itemCode: "",
				itemName: "",
				fromLocation: "",
				toLocation: "",
				transferQty: "0",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create ITR record")

		if (input.items && input.items.length > 0) {
			const rows = input.items.map((item, index) => ({
				itrReportId: created.id,
				lineNo: index + 1,
				dateAcquired: item.dateAcquired ? new Date(item.dateAcquired) : null,
				itemNo: item.itemNo ?? "",
				icsNo: item.icsNo ?? "",
				icsDate: item.icsDate ? new Date(item.icsDate) : null,
				description: item.description ?? "",
				amount: item.amount,
				conditionOfInventory: item.conditionOfInventory ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(itrReportItems).values(rows)
		}

		return this.get(itrNo)
	}

	async updateItr(input: UpdateItrInput): Promise<ItrOutput> {
		const [report] = await this.db
			.select()
			.from(itrReports)
			.where(eq(itrReports.itrNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("ITR record not found")

		await this.db
			.update(itrReports)
			.set({
				entityName: input.entityName ?? report.entityName,
				fundCluster: input.fundCluster ?? report.fundCluster,
				fromAccountableOfficerAgencyFundCluster: input.fromAccountableOfficer ?? report.fromAccountableOfficerAgencyFundCluster,
				toAccountableOfficerAgencyFundCluster: input.toAccountableOfficer ?? report.toAccountableOfficerAgencyFundCluster,
				transferDate: input.transferDate ? new Date(input.transferDate) : report.transferDate,
				transferType: input.transferType ?? report.transferType,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(itrReports.id, report.id))

		if (input.items) {
			await this.db
				.delete(itrReportItems)
				.where(eq(itrReportItems.itrReportId, report.id))

			if (input.items.length > 0) {
				const rows = input.items.map((item, index) => ({
					itrReportId: report.id,
					lineNo: index + 1,
					dateAcquired: item.dateAcquired ? new Date(item.dateAcquired) : null,
					itemNo: item.itemNo ?? "",
					icsNo: item.icsNo ?? "",
					icsDate: item.icsDate ? new Date(item.icsDate) : null,
					description: item.description ?? "",
					amount: item.amount,
					conditionOfInventory: item.conditionOfInventory ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(itrReportItems).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeItr(itrNo: string) {
		const [report] = await this.db
			.select()
			.from(itrReports)
			.where(eq(itrReports.itrNo, itrNo))
			.limit(1)

		if (!report) throw new NotFoundException("ITR record not found")

		await this.db.delete(itrReports).where(eq(itrReports.id, report.id))
		return { ok: true, itrNo }
	}

	private async _withItems(report: typeof itrReports.$inferSelect): Promise<ItrOutput> {
		const items = await this.db
			.select()
			.from(itrReportItems)
			.where(eq(itrReportItems.itrReportId, report.id))
			.orderBy(itrReportItems.lineNo)

		return {
			id: report.itrNo,
			itrNo: report.itrNo,
			entityName: report.entityName ?? "",
			fundCluster: report.fundCluster ?? "",
			fromAccountableOfficer: report.fromAccountableOfficerAgencyFundCluster ?? "",
			toAccountableOfficer: report.toAccountableOfficerAgencyFundCluster ?? "",
			transferDate: report.transferDate?.toISOString() ?? "",
			transferType: report.transferType ?? "",
			status: report.status,
			items: items.map(i => ({
				id: i.id,
				lineNo: i.lineNo,
				dateAcquired: i.dateAcquired?.toISOString() ?? "",
				itemNo: i.itemNo ?? "",
				icsNo: i.icsNo ?? "",
				icsDate: i.icsDate?.toISOString() ?? "",
				description: i.description ?? "",
				amount: i.amount,
				conditionOfInventory: i.conditionOfInventory ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
