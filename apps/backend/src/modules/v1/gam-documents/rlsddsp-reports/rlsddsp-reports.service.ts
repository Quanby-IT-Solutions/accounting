import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rlsddspReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RlsddspOutput = V1Outputs["rlsddspReports"]["list"][number]
type CreateRlsddspInput = V1Inputs["rlsddspReports"]["create"]
type UpdateRlsddspInput = V1Inputs["rlsddspReports"]["update"]

function toDate(value?: string): Date | null {
	if (!value) return null
	const d = new Date(value)
	return isNaN(d.getTime()) ? null : d
}

@Injectable()
export class RlsddspReportsService {
	private readonly db = createDBClient()

	async list(): Promise<RlsddspOutput[]> {
		const reports = await this.db
			.select()
			.from(rlsddspReports)
			.orderBy(desc(rlsddspReports.createdAt))

		return reports.map(r => this._toOutput(r))
	}

	async get(rlsddspNo: string): Promise<RlsddspOutput> {
		const [report] = await this.db
			.select()
			.from(rlsddspReports)
			.where(eq(rlsddspReports.rlsddspNo, rlsddspNo))
			.limit(1)

		if (!report) throw new NotFoundException("RLSDDSP record not found")
		return this._toOutput(report)
	}

	async createRlsddsp(input: CreateRlsddspInput): Promise<RlsddspOutput> {
		const rlsddspNo = `RLSDDSP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(rlsddspReports)
			.values({
				rlsddspNo,
				entityName: input.entityName ?? "",
				fundCluster: input.fundCluster ?? "",
				departmentOffice: input.departmentOffice ?? "",
				accountableOfficer: input.accountableOfficer ?? "",
				designation: input.designation ?? "",
				policeNotified: input.policeNotified ?? "No",
				policeStation: input.policeStation ?? "",
				policeNotifiedDate: toDate(input.policeNotifiedDate),
				rlsddspDate: toDate(input.rlsddspDate),
				icsNo: input.icsNo ?? "",
				icsDate: toDate(input.icsDate),
				statusOfProperty: input.statusOfProperty ?? "",
				propertyNo: input.propertyNo ?? "",
				description: input.description ?? "",
				acquisitionCost: input.acquisitionCost ?? "0",
				circumstances: input.circumstances ?? "",
				accountableOfficerSignature: input.accountableOfficerSignature ?? "",
				accountableOfficerDate: toDate(input.accountableOfficerDate),
				governmentIssuedId: input.governmentIssuedId ?? "",
				idNo: input.idNo ?? "",
				idDateIssued: toDate(input.idDateIssued),
				immediateSupervisorSignature: input.immediateSupervisorSignature ?? "",
				immediateSupervisorDate: toDate(input.immediateSupervisorDate),
				swornDate: toDate(input.swornDate),
				docNo: input.docNo ?? "",
				pageNo: input.pageNo ?? "",
				bookNo: input.bookNo ?? "",
				seriesOf: input.seriesOf ?? "",
				notaryPublic: input.notaryPublic ?? "",
				// legacy NOT NULL columns
				incidentType: "",
				custodian: "",
				itemCode: "",
				quantity: "0",
				narrative: "",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create RLSDDSP record")
		return this.get(rlsddspNo)
	}

	async updateRlsddsp(input: UpdateRlsddspInput): Promise<RlsddspOutput> {
		const [report] = await this.db
			.select()
			.from(rlsddspReports)
			.where(eq(rlsddspReports.rlsddspNo, input.id))
			.limit(1)

		if (!report) throw new NotFoundException("RLSDDSP record not found")

		await this.db
			.update(rlsddspReports)
			.set({
				entityName: input.entityName ?? report.entityName,
				fundCluster: input.fundCluster ?? report.fundCluster,
				departmentOffice: input.departmentOffice ?? report.departmentOffice,
				accountableOfficer: input.accountableOfficer ?? report.accountableOfficer,
				designation: input.designation ?? report.designation,
				policeNotified: input.policeNotified ?? report.policeNotified,
				policeStation: input.policeStation ?? report.policeStation,
				policeNotifiedDate: input.policeNotifiedDate !== undefined ? toDate(input.policeNotifiedDate) : report.policeNotifiedDate,
				rlsddspDate: input.rlsddspDate !== undefined ? toDate(input.rlsddspDate) : report.rlsddspDate,
				icsNo: input.icsNo ?? report.icsNo,
				icsDate: input.icsDate !== undefined ? toDate(input.icsDate) : report.icsDate,
				statusOfProperty: input.statusOfProperty ?? report.statusOfProperty,
				propertyNo: input.propertyNo ?? report.propertyNo,
				description: input.description ?? report.description,
				acquisitionCost: input.acquisitionCost ?? report.acquisitionCost,
				circumstances: input.circumstances ?? report.circumstances,
				accountableOfficerSignature: input.accountableOfficerSignature ?? report.accountableOfficerSignature,
				accountableOfficerDate: input.accountableOfficerDate !== undefined ? toDate(input.accountableOfficerDate) : report.accountableOfficerDate,
				governmentIssuedId: input.governmentIssuedId ?? report.governmentIssuedId,
				idNo: input.idNo ?? report.idNo,
				idDateIssued: input.idDateIssued !== undefined ? toDate(input.idDateIssued) : report.idDateIssued,
				immediateSupervisorSignature: input.immediateSupervisorSignature ?? report.immediateSupervisorSignature,
				immediateSupervisorDate: input.immediateSupervisorDate !== undefined ? toDate(input.immediateSupervisorDate) : report.immediateSupervisorDate,
				swornDate: input.swornDate !== undefined ? toDate(input.swornDate) : report.swornDate,
				docNo: input.docNo ?? report.docNo,
				pageNo: input.pageNo ?? report.pageNo,
				bookNo: input.bookNo ?? report.bookNo,
				seriesOf: input.seriesOf ?? report.seriesOf,
				notaryPublic: input.notaryPublic ?? report.notaryPublic,
				status: input.status ?? report.status,
				updatedAt: new Date(),
			})
			.where(eq(rlsddspReports.id, report.id))

		return this.get(input.id)
	}

	async removeRlsddsp(rlsddspNo: string) {
		const [report] = await this.db
			.select()
			.from(rlsddspReports)
			.where(eq(rlsddspReports.rlsddspNo, rlsddspNo))
			.limit(1)

		if (!report) throw new NotFoundException("RLSDDSP record not found")

		await this.db.delete(rlsddspReports).where(eq(rlsddspReports.id, report.id))
		return { ok: true, rlsddspNo }
	}

	private _toOutput(report: typeof rlsddspReports.$inferSelect): RlsddspOutput {
		return {
			id: report.rlsddspNo,
			rlsddspNo: report.rlsddspNo,
			entityName: report.entityName ?? "",
			fundCluster: report.fundCluster ?? "",
			departmentOffice: report.departmentOffice ?? "",
			accountableOfficer: report.accountableOfficer ?? "",
			designation: report.designation ?? "",
			policeNotified: report.policeNotified ?? "",
			policeStation: report.policeStation ?? "",
			policeNotifiedDate: report.policeNotifiedDate?.toISOString() ?? "",
			rlsddspDate: report.rlsddspDate?.toISOString() ?? "",
			icsNo: report.icsNo ?? "",
			icsDate: report.icsDate?.toISOString() ?? "",
			statusOfProperty: report.statusOfProperty ?? "",
			propertyNo: report.propertyNo ?? "",
			description: report.description ?? "",
			acquisitionCost: report.acquisitionCost ?? "0",
			circumstances: report.circumstances ?? "",
			accountableOfficerSignature: report.accountableOfficerSignature ?? "",
			accountableOfficerDate: report.accountableOfficerDate?.toISOString() ?? "",
			governmentIssuedId: report.governmentIssuedId ?? "",
			idNo: report.idNo ?? "",
			idDateIssued: report.idDateIssued?.toISOString() ?? "",
			immediateSupervisorSignature: report.immediateSupervisorSignature ?? "",
			immediateSupervisorDate: report.immediateSupervisorDate?.toISOString() ?? "",
			swornDate: report.swornDate?.toISOString() ?? "",
			docNo: report.docNo ?? "",
			pageNo: report.pageNo ?? "",
			bookNo: report.bookNo ?? "",
			seriesOf: report.seriesOf ?? "",
			notaryPublic: report.notaryPublic ?? "",
			status: report.status,
			createdAt: report.createdAt?.toISOString() ?? "",
			updatedAt: report.updatedAt?.toISOString() ?? "",
		}
	}
}
