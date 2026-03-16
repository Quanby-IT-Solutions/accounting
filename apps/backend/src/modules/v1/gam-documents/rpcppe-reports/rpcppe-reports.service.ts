import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rpcppeLines, rpcppeReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RpcppeOutput = V1Outputs["rpcppeReports"]["list"][number]
type CreateRpcppeInput = V1Inputs["rpcppeReports"]["create"]
type UpdateRpcppeInput = V1Inputs["rpcppeReports"]["update"]

@Injectable()
export class RpcppeReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RpcppeOutput[]> {
		const reports = await this.db
			.select()
			.from(rpcppeReports)
			.orderBy(desc(rpcppeReports.createdAt))

		return Promise.all(reports.map(r => this._withLines(r)))
	}

	async get(rpcppeNo: string): Promise<RpcppeOutput> {
		const [report] = await this.db
			.select()
			.from(rpcppeReports)
			.where(eq(rpcppeReports.rpcppeNo, rpcppeNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCPPE record not found")
		return this._withLines(report)
	}

	async createRpcppe(input: CreateRpcppeInput): Promise<RpcppeOutput> {
		const rpcppeNo = `RPCPPE-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(rpcppeReports)
			.values({
				rpcppeNo,
				typeOfPropertyPlantEquipment: input.typeOfPropertyPlantEquipment ?? "",
				fundCluster: input.fundCluster ?? "",
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? "",
				officialDesignation: input.officialDesignation ?? "",
				entityName: input.entityName ?? "",
				dateOfAssumption: input.dateOfAssumption ? new Date(input.dateOfAssumption) : null,
				inventoryCommitteeSignature: input.inventoryCommitteeSignature ?? "",
				headOfAgencySignature: input.headOfAgencySignature ?? "",
				coaRepresentativeSignature: input.coaRepresentativeSignature ?? "",
				// legacy NOT NULL columns
				year: String(new Date().getFullYear()),
				propertyNo: "",
				assetName: "",
				propertyType: "",
				custodian: "",
				recordQty: "0",
				physicalQty: "0",
				condition: "",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RPCPPE record")

		if (input.lines && input.lines.length > 0) {
			const rows = input.lines.map((line, index) => ({
				rpcppeId: created.id,
				lineNo: index + 1,
				article: line.article ?? "",
				description: line.description ?? "",
				propertyNumber: line.propertyNumber ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				unitValue: line.unitValue,
				quantityPerPropertyCard: line.quantityPerPropertyCard,
				quantityPerPhysicalCount: line.quantityPerPhysicalCount,
				shortageOverageQuantity: line.shortageOverageQuantity,
				shortageOverageValue: line.shortageOverageValue,
				remarks: line.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(rpcppeLines).values(rows)
		}

		return this.get(rpcppeNo)
	}

	async updateRpcppe(input: UpdateRpcppeInput): Promise<RpcppeOutput> {
		const [report] = await this.db
			.select()
			.from(rpcppeReports)
			.where(eq(rpcppeReports.rpcppeNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RPCPPE record not found")

		await this.db
			.update(rpcppeReports)
			.set({
				typeOfPropertyPlantEquipment: input.typeOfPropertyPlantEquipment ?? report.typeOfPropertyPlantEquipment,
				fundCluster: input.fundCluster ?? report.fundCluster,
				nameOfAccountableOfficer: input.nameOfAccountableOfficer ?? report.nameOfAccountableOfficer,
				officialDesignation: input.officialDesignation ?? report.officialDesignation,
				entityName: input.entityName ?? report.entityName,
				dateOfAssumption: input.dateOfAssumption ? new Date(input.dateOfAssumption) : report.dateOfAssumption,
				inventoryCommitteeSignature: input.inventoryCommitteeSignature ?? report.inventoryCommitteeSignature,
				headOfAgencySignature: input.headOfAgencySignature ?? report.headOfAgencySignature,
				coaRepresentativeSignature: input.coaRepresentativeSignature ?? report.coaRepresentativeSignature,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(rpcppeReports.id, report.id))

		if (input.lines) {
			await this.db.delete(rpcppeLines).where(eq(rpcppeLines.rpcppeId, report.id))

			if (input.lines.length > 0) {
				const rows = input.lines.map((line, index) => ({
					rpcppeId: report.id,
					lineNo: index + 1,
					article: line.article ?? "",
					description: line.description ?? "",
					propertyNumber: line.propertyNumber ?? "",
					unitOfMeasure: line.unitOfMeasure ?? "",
					unitValue: line.unitValue,
					quantityPerPropertyCard: line.quantityPerPropertyCard,
					quantityPerPhysicalCount: line.quantityPerPhysicalCount,
					shortageOverageQuantity: line.shortageOverageQuantity,
					shortageOverageValue: line.shortageOverageValue,
					remarks: line.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(rpcppeLines).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removeRpcppe(rpcppeNo: string) {
		const [report] = await this.db
			.select()
			.from(rpcppeReports)
			.where(eq(rpcppeReports.rpcppeNo, rpcppeNo))
			.limit(1)

		if (!report) throw new NotFoundException("RPCPPE record not found")

		await this.db.delete(rpcppeReports).where(eq(rpcppeReports.id, report.id))
		return { ok: true, rpcppeNo }
	}

	private async _withLines(report: typeof rpcppeReports.$inferSelect): Promise<RpcppeOutput> {
		const lines = await this.db
			.select()
			.from(rpcppeLines)
			.where(eq(rpcppeLines.rpcppeId, report.id))
			.orderBy(rpcppeLines.lineNo)

		return {
			id: report.rpcppeNo,
			rpcppeNo: report.rpcppeNo,
			typeOfPropertyPlantEquipment: report.typeOfPropertyPlantEquipment ?? "",
			fundCluster: report.fundCluster ?? "",
			nameOfAccountableOfficer: report.nameOfAccountableOfficer ?? "",
			officialDesignation: report.officialDesignation ?? "",
			entityName: report.entityName ?? "",
			dateOfAssumption: report.dateOfAssumption?.toISOString().slice(0, 10) ?? "",
			inventoryCommitteeSignature: report.inventoryCommitteeSignature ?? "",
			headOfAgencySignature: report.headOfAgencySignature ?? "",
			coaRepresentativeSignature: report.coaRepresentativeSignature ?? "",
			status: report.status,
			lines: lines.map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				article: line.article ?? "",
				description: line.description ?? "",
				propertyNumber: line.propertyNumber ?? "",
				unitOfMeasure: line.unitOfMeasure ?? "",
				unitValue: String(line.unitValue ?? "0"),
				quantityPerPropertyCard: String(line.quantityPerPropertyCard ?? "0"),
				quantityPerPhysicalCount: String(line.quantityPerPhysicalCount ?? "0"),
				shortageOverageQuantity: String(line.shortageOverageQuantity ?? "0"),
				shortageOverageValue: String(line.shortageOverageValue ?? "0"),
				remarks: line.remarks ?? "",
			})),
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
