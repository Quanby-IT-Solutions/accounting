import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rspiLines, rspiReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RspiOutput = V1Outputs["rspiReports"]["list"][number]
type CreateRspiInput = V1Inputs["rspiReports"]["create"]
type UpdateRspiInput = V1Inputs["rspiReports"]["update"]

@Injectable()
export class RspiReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RspiOutput[]> {
		const reports = await this.db
			.select()
			.from(rspiReports)
			.orderBy(desc(rspiReports.createdAt))

		return Promise.all(reports.map(r => this._withLines(r)))
	}

	async get(rspiNo: string): Promise<RspiOutput> {
		const [report] = await this.db
			.select()
			.from(rspiReports)
			.where(eq(rspiReports.rspiNo, rspiNo))
			.limit(1)

		if (!report) throw new NotFoundException("RSPI record not found")
		return this._withLines(report)
	}

	async createRspi(input: CreateRspiInput): Promise<RspiOutput> {
		const rspiNo = `RSPI-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(rspiReports)
			.values({
				rspiNo,
				entityName: input.entityName ?? "",
				fundCluster: input.fundCluster ?? "",
				serialNo: input.serialNo ?? "",
				reportDate: input.reportDate ? new Date(input.reportDate) : null,
				certifiedBy: input.certifiedBy ?? "",
				postedBy: input.postedBy ?? "",
				certificationDate: input.certificationDate ? new Date(input.certificationDate) : null,
				// legacy columns required by DB schema
				itemCode: "",
				itemName: "",
				beginningQty: "0",
				receivedQty: "0",
				issuedQty: "0",
				endingQty: "0",
				period: "",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RSPI record")

		if (input.lines && input.lines.length > 0) {
			const rows = input.lines.map((line, index) => ({
				rspiId: created.id,
				lineNo: index + 1,
				icsNo: line.icsNo ?? "",
				responsibilityCenterCode: line.responsibilityCenterCode ?? "",
				semiExpendablePropertyNo: line.semiExpendablePropertyNo ?? "",
				itemDescription: line.itemDescription ?? "",
				unit: line.unit ?? "",
				quantityIssued: line.quantityIssued,
				unitCost: line.unitCost,
				amount: line.amount,
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(rspiLines).values(rows)
		}

		return this.get(rspiNo)
	}

	async updateRspi(input: UpdateRspiInput): Promise<RspiOutput> {
		const [report] = await this.db
			.select()
			.from(rspiReports)
			.where(eq(rspiReports.rspiNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RSPI record not found")

		await this.db
			.update(rspiReports)
			.set({
				entityName: input.entityName ?? report.entityName,
				fundCluster: input.fundCluster ?? report.fundCluster,
				serialNo: input.serialNo ?? report.serialNo,
				reportDate: input.reportDate ? new Date(input.reportDate) : report.reportDate,
				certifiedBy: input.certifiedBy ?? report.certifiedBy,
				postedBy: input.postedBy ?? report.postedBy,
				certificationDate: input.certificationDate ? new Date(input.certificationDate) : report.certificationDate,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(rspiReports.id, report.id))

		if (input.lines) {
			await this.db.delete(rspiLines).where(eq(rspiLines.rspiId, report.id))

			if (input.lines.length > 0) {
				const rows = input.lines.map((line, index) => ({
					rspiId: report.id,
					lineNo: index + 1,
					icsNo: line.icsNo ?? "",
					responsibilityCenterCode: line.responsibilityCenterCode ?? "",
					semiExpendablePropertyNo: line.semiExpendablePropertyNo ?? "",
					itemDescription: line.itemDescription ?? "",
					unit: line.unit ?? "",
					quantityIssued: line.quantityIssued,
					unitCost: line.unitCost,
					amount: line.amount,
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(rspiLines).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeRspi(rspiNo: string) {
		const [report] = await this.db
			.select()
			.from(rspiReports)
			.where(eq(rspiReports.rspiNo, rspiNo))
			.limit(1)

		if (!report) throw new NotFoundException("RSPI record not found")

		await this.db.delete(rspiReports).where(eq(rspiReports.id, report.id))
		return { ok: true, rspiNo }
	}

	private async _withLines(report: typeof rspiReports.$inferSelect): Promise<RspiOutput> {
		const lines = await this.db
			.select()
			.from(rspiLines)
			.where(eq(rspiLines.rspiId, report.id))
			.orderBy(rspiLines.lineNo)

		return {
			id: report.rspiNo,
			rspiNo: report.rspiNo,
			entityName: report.entityName ?? "",
			fundCluster: report.fundCluster ?? "",
			serialNo: report.serialNo ?? "",
			reportDate: report.reportDate?.toISOString() ?? "",
			certifiedBy: report.certifiedBy ?? "",
			postedBy: report.postedBy ?? "",
			certificationDate: report.certificationDate?.toISOString() ?? "",
			status: report.status,
			lines: lines.map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				icsNo: l.icsNo ?? "",
				responsibilityCenterCode: l.responsibilityCenterCode ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				itemDescription: l.itemDescription ?? "",
				unit: l.unit ?? "",
				quantityIssued: l.quantityIssued,
				unitCost: l.unitCost,
				amount: l.amount,
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
