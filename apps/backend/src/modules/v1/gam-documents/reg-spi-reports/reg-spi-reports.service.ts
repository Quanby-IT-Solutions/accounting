import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { regSpiEntries, regSpiReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RegSpiOutput = V1Outputs["regSpiReports"]["list"][number]
type CreateRegSpiInput = V1Inputs["regSpiReports"]["create"]
type UpdateRegSpiInput = V1Inputs["regSpiReports"]["update"]

@Injectable()
export class RegSpiReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RegSpiOutput[]> {
		const reports = await this.db
			.select()
			.from(regSpiReports)
			.orderBy(desc(regSpiReports.createdAt))

		return Promise.all(reports.map(r => this._withEntries(r)))
	}

	async get(regSpiNo: string): Promise<RegSpiOutput> {
		const [report] = await this.db
			.select()
			.from(regSpiReports)
			.where(eq(regSpiReports.regSpiNo, regSpiNo))
			.limit(1)

		if (!report) throw new NotFoundException("RegSPI record not found")
		return this._withEntries(report)
	}

	async createRegSpi(input: CreateRegSpiInput): Promise<RegSpiOutput> {
		const regSpiNo = `REGSPI-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(regSpiReports)
			.values({
				regSpiNo,
				entityName: input.entityName ?? "",
				semiExpendableProperty: input.semiExpendableProperty ?? "",
				fundCluster: input.fundCluster ?? "",
				sheetNumber: input.sheetNumber ?? "",
				itemCode: "",
				itemName: "",
				stockNo: "",
				unit: "",
				quantity: "0",
				unitCost: "0",
				totalCost: "0",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RegSPI record")

		if (input.entries && input.entries.length > 0) {
			const rows = input.entries.map((entry, index) => ({
				regSpiId: created.id,
				lineNo: index + 1,
				entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
				reference: entry.reference ?? "",
				iicRrspNo: entry.iicRrspNo ?? "",
				semiExpendablePropertyNo: entry.semiExpendablePropertyNo ?? "",
				itemDescription: entry.itemDescription ?? "",
				estimatedUsefulLife: entry.estimatedUsefulLife ?? "",
				issuedQty: entry.issuedQty,
				issuedOfficeOfficer: entry.issuedOfficeOfficer ?? "",
				returnedQty: entry.returnedQty,
				returnedOfficeOfficer: entry.returnedOfficeOfficer ?? "",
				reissuedQty: entry.reissuedQty,
				reissuedOfficeOfficer: entry.reissuedOfficeOfficer ?? "",
				disposedQty: entry.disposedQty,
				balance: entry.balance,
				amount: entry.amount,
				remarks: entry.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(regSpiEntries).values(rows)
		}

		return this.get(regSpiNo)
	}

	async updateRegSpi(input: UpdateRegSpiInput): Promise<RegSpiOutput> {
		const [report] = await this.db
			.select()
			.from(regSpiReports)
			.where(eq(regSpiReports.regSpiNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RegSPI record not found")

		await this.db
			.update(regSpiReports)
			.set({
				entityName: input.entityName ?? report.entityName,
				semiExpendableProperty: input.semiExpendableProperty ?? report.semiExpendableProperty,
				fundCluster: input.fundCluster ?? report.fundCluster,
				sheetNumber: input.sheetNumber ?? report.sheetNumber,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(regSpiReports.id, report.id))

		if (input.entries) {
			await this.db
				.delete(regSpiEntries)
				.where(eq(regSpiEntries.regSpiId, report.id))

			if (input.entries.length > 0) {
				const rows = input.entries.map((entry, index) => ({
					regSpiId: report.id,
					lineNo: index + 1,
					entryDate: entry.entryDate ? new Date(entry.entryDate) : null,
					reference: entry.reference ?? "",
					iicRrspNo: entry.iicRrspNo ?? "",
					semiExpendablePropertyNo: entry.semiExpendablePropertyNo ?? "",
					itemDescription: entry.itemDescription ?? "",
					estimatedUsefulLife: entry.estimatedUsefulLife ?? "",
					issuedQty: entry.issuedQty,
					issuedOfficeOfficer: entry.issuedOfficeOfficer ?? "",
					returnedQty: entry.returnedQty,
					returnedOfficeOfficer: entry.returnedOfficeOfficer ?? "",
					reissuedQty: entry.reissuedQty,
					reissuedOfficeOfficer: entry.reissuedOfficeOfficer ?? "",
					disposedQty: entry.disposedQty,
					balance: entry.balance,
					amount: entry.amount,
					remarks: entry.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(regSpiEntries).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeRegSpi(regSpiNo: string) {
		const [report] = await this.db
			.select()
			.from(regSpiReports)
			.where(eq(regSpiReports.regSpiNo, regSpiNo))
			.limit(1)

		if (!report) throw new NotFoundException("RegSPI record not found")

		await this.db.delete(regSpiReports).where(eq(regSpiReports.id, report.id))
		return { ok: true, regSpiNo }
	}

	private async _withEntries(report: typeof regSpiReports.$inferSelect): Promise<RegSpiOutput> {
		const entries = await this.db
			.select()
			.from(regSpiEntries)
			.where(eq(regSpiEntries.regSpiId, report.id))
			.orderBy(regSpiEntries.lineNo)

		return {
			id: report.regSpiNo,
			regSpiNo: report.regSpiNo,
			entityName: report.entityName ?? "",
			semiExpendableProperty: report.semiExpendableProperty ?? "",
			fundCluster: report.fundCluster ?? "",
			sheetNumber: report.sheetNumber ?? "",
			status: report.status,
			entries: entries.map(e => ({
				id: e.id,
				lineNo: e.lineNo,
				entryDate: e.entryDate?.toISOString() ?? "",
				reference: e.reference ?? "",
				iicRrspNo: e.iicRrspNo ?? "",
				semiExpendablePropertyNo: e.semiExpendablePropertyNo ?? "",
				itemDescription: e.itemDescription ?? "",
				estimatedUsefulLife: e.estimatedUsefulLife ?? "",
				issuedQty: e.issuedQty,
				issuedOfficeOfficer: e.issuedOfficeOfficer ?? "",
				returnedQty: e.returnedQty,
				returnedOfficeOfficer: e.returnedOfficeOfficer ?? "",
				reissuedQty: e.reissuedQty,
				reissuedOfficeOfficer: e.reissuedOfficeOfficer ?? "",
				disposedQty: e.disposedQty,
				balance: e.balance,
				amount: e.amount,
				remarks: e.remarks ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
