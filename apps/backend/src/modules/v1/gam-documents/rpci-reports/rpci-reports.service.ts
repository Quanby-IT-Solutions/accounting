import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rpciReportLines, rpciReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RpciOutput = V1Outputs["rpciReports"]["list"][number]
type CreateRpciInput = V1Inputs["rpciReports"]["create"]
type UpdateRpciInput = V1Inputs["rpciReports"]["update"]

@Injectable()
export class RpciReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RpciOutput[]> {
		const reports = await this.db
			.select()
			.from(rpciReports)
			.orderBy(desc(rpciReports.createdAt))

		return Promise.all(reports.map(r => this._withLines(r)))
	}

	async get(rpciNo: string): Promise<RpciOutput> {
		const [report] = await this.db
			.select()
			.from(rpciReports)
			.where(eq(rpciReports.rpciNo, rpciNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCI record not found")
		return this._withLines(report)
	}

	async createRpci(input: CreateRpciInput): Promise<RpciOutput> {
		const rpciNo = `RPCI-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(rpciReports)
			.values({
				rpciNo,
				typeOfInventory: input.typeOfInventory ?? "",
				asAtDate: input.asAtDate ? new Date(input.asAtDate) : null,
				fundCluster: input.fundCluster ?? "",
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? "",
				officialDesignation: input.officialDesignation ?? "",
				entityName: input.entityName ?? "",
				// legacy NOT NULL columns
				period: "",
				itemCode: "",
				itemName: "",
				warehouse: "",
				balancePerCard: "0",
				unitValue: "0",
				onHandPerCount: "0",
				shortageOverage: "0",
				cardQty: "0",
				physicalQty: "0",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RPCI record")

		if (input.lines && input.lines.length > 0) {
			const rows = input.lines.map((line, index) => ({
				rpciReportId: created.id,
				lineNo: index + 1,
				article: line.article ?? "",
				description: line.description ?? "",
				stockNo: line.stockNo ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				balancePerCard: line.balancePerCard,
				unitValue: line.unitValue,
				onHandPerCount: line.onHandPerCount,
				shortageOverage: line.shortageOverage,
				remarks: line.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(rpciReportLines).values(rows)
		}

		return this.get(rpciNo)
	}

	async updateRpci(input: UpdateRpciInput): Promise<RpciOutput> {
		const [report] = await this.db
			.select()
			.from(rpciReports)
			.where(eq(rpciReports.rpciNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RPCI record not found")

		await this.db
			.update(rpciReports)
			.set({
				typeOfInventory: input.typeOfInventory ?? report.typeOfInventory,
				asAtDate: input.asAtDate ? new Date(input.asAtDate) : report.asAtDate,
				fundCluster: input.fundCluster ?? report.fundCluster,
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? report.nameOfAccountableOfficer,
				officialDesignation: input.officialDesignation ?? report.officialDesignation,
				entityName: input.entityName ?? report.entityName,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(rpciReports.id, report.id))

		if (input.lines) {
			await this.db.delete(rpciReportLines).where(eq(rpciReportLines.rpciReportId, report.id))

			if (input.lines.length > 0) {
				const rows = input.lines.map((line, index) => ({
					rpciReportId: report.id,
					lineNo: index + 1,
					article: line.article ?? "",
					description: line.description ?? "",
					stockNo: line.stockNo ?? "",
					unitOfMeasure: line.unitOfMeasure ?? "",
					balancePerCard: line.balancePerCard,
					unitValue: line.unitValue,
					onHandPerCount: line.onHandPerCount,
					shortageOverage: line.shortageOverage,
					remarks: line.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(rpciReportLines).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeRpci(rpciNo: string) {
		const [report] = await this.db
			.select()
			.from(rpciReports)
			.where(eq(rpciReports.rpciNo, rpciNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCI record not found")

		await this.db.delete(rpciReports).where(eq(rpciReports.id, report.id))
		return { ok: true, rpciNo }
	}

	private async _withLines(report: typeof rpciReports.$inferSelect): Promise<RpciOutput> {
		const lines = await this.db
			.select()
			.from(rpciReportLines)
			.where(eq(rpciReportLines.rpciReportId, report.id))
			.orderBy(rpciReportLines.lineNo)

		return {
			id: report.rpciNo,
			rpciNo: report.rpciNo,
			typeOfInventory: report.typeOfInventory ?? "",
			asAtDate: report.asAtDate?.toISOString().slice(0, 10) ?? "",
			fundCluster: report.fundCluster ?? "",
			nameOfAccountableOfficer: report.nameOfAccountableOfficer ?? "",
			officialDesignation: report.officialDesignation ?? "",
			entityName: report.entityName ?? "",
			dateOfAssumption: "",
			certifiedCorrectBy: "",
			approvedBy: "",
			verifiedBy: "",
			status: report.status,
			lines: lines.map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				article: line.article ?? "",
				description: line.description ?? "",
				stockNo: line.stockNo ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				balancePerCard: String(line.balancePerCard ?? "0"),
				unitValue: String(line.unitValue ?? "0"),
				onHandPerCount: String(line.onHandPerCount ?? "0"),
				shortageOverage: String(line.shortageOverage ?? "0"),
				remarks: line.remarks ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
