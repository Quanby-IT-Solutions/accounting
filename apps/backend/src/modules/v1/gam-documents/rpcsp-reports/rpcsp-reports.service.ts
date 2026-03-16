import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rpcspLines, rpcspReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RpcspOutput = V1Outputs["rpcspReports"]["list"][number]
type CreateRpcspInput = V1Inputs["rpcspReports"]["create"]
type UpdateRpcspInput = V1Inputs["rpcspReports"]["update"]

@Injectable()
export class RpcspReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RpcspOutput[]> {
		const reports = await this.db
			.select()
			.from(rpcspReports)
			.orderBy(desc(rpcspReports.createdAt))

		return Promise.all(reports.map(r => this._withLines(r)))
	}

	async get(rpcspNo: string): Promise<RpcspOutput> {
		const [report] = await this.db
			.select()
			.from(rpcspReports)
			.where(eq(rpcspReports.rpcspNo, rpcspNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCSP record not found")
		return this._withLines(report)
	}

	async createRpcsp(input: CreateRpcspInput): Promise<RpcspOutput> {
		const rpcspNo = `RPCSP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(rpcspReports)
			.values({
				rpcspNo,
				fundCluster: input.fundCluster ?? "",
				forWhich: input.forWhich ?? "",
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? "",
				officialDesignation: input.officialDesignation ?? "",
				entityName: input.entityName ?? "",
				dateOfAssumption: input.dateOfAssumption ? new Date(input.dateOfAssumption) : null,
				certifiedCorrectBy: input.certifiedCorrectBy ?? "",
				approvedBy: input.approvedBy ?? "",
				verifiedBy: input.verifiedBy ?? "",
				// legacy columns required by DB schema
				period: "",
				itemCode: "",
				itemName: "",
				cardQty: "0",
				physicalQty: "0",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RPCSP record")

		if (input.lines && input.lines.length > 0) {
			const rows = input.lines.map((line, index) => ({
				rpcspId: created.id,
				lineNo: index + 1,
				article: line.article ?? "",
				description: line.description ?? "",
				semiExpendablePropertyNo: line.semiExpendablePropertyNo ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				unitValue: line.unitValue,
				balancePerCardQty: line.balancePerCardQty,
				onHandPerCardQty: line.onHandPerCardQty,
				shortageOverageQty: line.shortageOverageQty,
				shortageOverageValue: line.shortageOverageValue,
				remarks: line.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(rpcspLines).values(rows)
		}

		return this.get(rpcspNo)
	}

	async updateRpcsp(input: UpdateRpcspInput): Promise<RpcspOutput> {
		const [report] = await this.db
			.select()
			.from(rpcspReports)
			.where(eq(rpcspReports.rpcspNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RPCSP record not found")

		await this.db
			.update(rpcspReports)
			.set({
				fundCluster: input.fundCluster ?? report.fundCluster,
				forWhich: input.forWhich ?? report.forWhich,
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? report.nameOfAccountableOfficer,
				officialDesignation: input.officialDesignation ?? report.officialDesignation,
				entityName: input.entityName ?? report.entityName,
				dateOfAssumption: input.dateOfAssumption ? new Date(input.dateOfAssumption) : report.dateOfAssumption,
				certifiedCorrectBy: input.certifiedCorrectBy ?? report.certifiedCorrectBy,
				approvedBy: input.approvedBy ?? report.approvedBy,
				verifiedBy: input.verifiedBy ?? report.verifiedBy,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(rpcspReports.id, report.id))

		if (input.lines) {
			await this.db.delete(rpcspLines).where(eq(rpcspLines.rpcspId, report.id))

			if (input.lines.length > 0) {
				const rows = input.lines.map((line, index) => ({
					rpcspId: report.id,
					lineNo: index + 1,
					article: line.article ?? "",
					description: line.description ?? "",
					semiExpendablePropertyNo: line.semiExpendablePropertyNo ?? "",
					unitOfMeasure: line.unitOfMeasure ?? "",
					unitValue: line.unitValue,
					balancePerCardQty: line.balancePerCardQty,
					onHandPerCardQty: line.onHandPerCardQty,
					shortageOverageQty: line.shortageOverageQty,
					shortageOverageValue: line.shortageOverageValue,
					remarks: line.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(rpcspLines).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeRpcsp(rpcspNo: string) {
		const [report] = await this.db
			.select()
			.from(rpcspReports)
			.where(eq(rpcspReports.rpcspNo, rpcspNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCSP record not found")

		await this.db.delete(rpcspReports).where(eq(rpcspReports.id, report.id))
		return { ok: true, rpcspNo }
	}

	private async _withLines(report: typeof rpcspReports.$inferSelect): Promise<RpcspOutput> {
		const lines = await this.db
			.select()
			.from(rpcspLines)
			.where(eq(rpcspLines.rpcspId, report.id))
			.orderBy(rpcspLines.lineNo)

		return {
			id: report.rpcspNo,
			rpcspNo: report.rpcspNo,
			fundCluster: report.fundCluster ?? "",
			forWhich: report.forWhich ?? "",
			nameOfAccountableOfficer: report.nameOfAccountableOfficer ?? "",
			officialDesignation: report.officialDesignation ?? "",
			entityName: report.entityName ?? "",
			dateOfAssumption: report.dateOfAssumption?.toISOString() ?? "",
			certifiedCorrectBy: report.certifiedCorrectBy ?? "",
			approvedBy: report.approvedBy ?? "",
			verifiedBy: report.verifiedBy ?? "",
			status: report.status,
			lines: lines.map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				article: l.article ?? "",
				description: l.description ?? "",
				semiExpendablePropertyNo: l.semiExpendablePropertyNo ?? "",
				unitOfMeasure: l.unitOfMeasure ?? "",
				unitValue: l.unitValue,
				balancePerCardQty: l.balancePerCardQty,
				onHandPerCardQty: l.onHandPerCardQty,
				shortageOverageQty: l.shortageOverageQty,
				shortageOverageValue: l.shortageOverageValue,
				remarks: l.remarks ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
