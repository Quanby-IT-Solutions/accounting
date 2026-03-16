import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { propertyTransferReportItems, propertyTransferReports } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type PTROutput = V1Outputs["propertyTransferReports"]["list"][number]
type CreatePTRInput = V1Inputs["propertyTransferReports"]["create"]
type UpdatePTRInput = V1Inputs["propertyTransferReports"]["update"]

@Injectable()
export class PropertyTransferReportsService {
	private readonly db = createDBClient()

	async list(): Promise<PTROutput[]> {
		const ptrs = await this.db
			.select()
			.from(propertyTransferReports)
			.orderBy(desc(propertyTransferReports.createdAt))

		return Promise.all(ptrs.map(ptr => this._withItems(ptr)))
	}

	async get(id: number): Promise<PTROutput> {
		const [ptr] = await this.db
			.select()
			.from(propertyTransferReports)
			.where(eq(propertyTransferReports.id, id))
			.limit(1)

		if (!ptr) throw new NotFoundException("Property transfer report not found")
		return this._withItems(ptr)
	}

	async create(input: CreatePTRInput): Promise<PTROutput> {
		const ptrNo = `PTR-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const [created] = await this.db
			.insert(propertyTransferReports)
			.values({
				ptrNo,
				entityName: input.entityName,
				fundCluster: input.fundCluster,
				fromAccountableOfficerAgencyFundCluster: input.fromAccountableOfficerAgencyFundCluster,
				toAccountableOfficerAgencyFundCluster: input.toAccountableOfficerAgencyFundCluster,
				ptrDate: input.ptrDate ? new Date(input.ptrDate) : undefined,
				transferType: input.transferType,
				othersSpecify: input.othersSpecify,
				reasonForTransfer: input.reasonForTransfer,
				approvedBySig: input.approvedBySig,
				approvedByName: input.approvedByName,
				approvedByDesignation: input.approvedByDesignation,
				approvedByDate: input.approvedByDate ? new Date(input.approvedByDate) : undefined,
				releasedIssuedBySig: input.releasedIssuedBySig,
				releasedIssuedByName: input.releasedIssuedByName,
				releasedIssuedByDesignation: input.releasedIssuedByDesignation,
				releasedIssuedByDate: input.releasedIssuedByDate ? new Date(input.releasedIssuedByDate) : undefined,
				receivedBySig: input.receivedBySig,
				receivedByName: input.receivedByName,
				receivedByDesignation: input.receivedByDesignation,
				receivedByDate: input.receivedByDate ? new Date(input.receivedByDate) : undefined,
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create property transfer report")

		if (input.items && input.items.length > 0) {
			const rows = input.items.map((item, index) => ({
				ptrId: created.id,
				lineNo: index + 1,
				dateAcquired: item.dateAcquired ? new Date(item.dateAcquired) : undefined,
				propertyNo: item.propertyNo,
				description: item.description,
				amount: item.amount,
				conditionOfPpe: item.conditionOfPpe,
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(propertyTransferReportItems).values(rows)
		}

		return this.get(created.id)
	}

	async update(input: UpdatePTRInput): Promise<PTROutput> {
		const ptrId = Number(input.id)
		const [ptr] = await this.db
			.select()
			.from(propertyTransferReports)
			.where(eq(propertyTransferReports.id, ptrId))
			.limit(1)

		if (!ptr) throw new NotFoundException("Property transfer report not found")

		await this.db
			.update(propertyTransferReports)
			.set({
				entityName: input.entityName ?? ptr.entityName,
				fundCluster: input.fundCluster ?? ptr.fundCluster,
				fromAccountableOfficerAgencyFundCluster: input.fromAccountableOfficerAgencyFundCluster ?? ptr.fromAccountableOfficerAgencyFundCluster,
				toAccountableOfficerAgencyFundCluster: input.toAccountableOfficerAgencyFundCluster ?? ptr.toAccountableOfficerAgencyFundCluster,
				ptrDate: (input.ptrDate ? new Date(input.ptrDate) : undefined) ?? ptr.ptrDate,
				transferType: input.transferType ?? ptr.transferType,
				othersSpecify: input.othersSpecify ?? ptr.othersSpecify,
				reasonForTransfer: input.reasonForTransfer ?? ptr.reasonForTransfer,
				approvedBySig: input.approvedBySig ?? ptr.approvedBySig,
				approvedByName: input.approvedByName ?? ptr.approvedByName,
				approvedByDesignation: input.approvedByDesignation ?? ptr.approvedByDesignation,
				approvedByDate: (input.approvedByDate ? new Date(input.approvedByDate) : undefined) ?? ptr.approvedByDate,
				releasedIssuedBySig: input.releasedIssuedBySig ?? ptr.releasedIssuedBySig,
				releasedIssuedByName: input.releasedIssuedByName ?? ptr.releasedIssuedByName,
				releasedIssuedByDesignation: input.releasedIssuedByDesignation ?? ptr.releasedIssuedByDesignation,
				releasedIssuedByDate: (input.releasedIssuedByDate ? new Date(input.releasedIssuedByDate) : undefined) ?? ptr.releasedIssuedByDate,
				receivedBySig: input.receivedBySig ?? ptr.receivedBySig,
				receivedByName: input.receivedByName ?? ptr.receivedByName,
				receivedByDesignation: input.receivedByDesignation ?? ptr.receivedByDesignation,
				receivedByDate: (input.receivedByDate ? new Date(input.receivedByDate) : undefined) ?? ptr.receivedByDate,
				status: input.status ?? ptr.status,
				updatedAt: new Date(),
			})
			.where(eq(propertyTransferReports.id, ptr.id))

		if (input.items) {
			await this.db
				.delete(propertyTransferReportItems)
				.where(eq(propertyTransferReportItems.ptrId, ptr.id))

			if (input.items.length > 0) {
				const rows = input.items.map((item, index) => ({
					ptrId: ptr.id,
					lineNo: index + 1,
					dateAcquired: item.dateAcquired ? new Date(item.dateAcquired) : undefined,
					propertyNo: item.propertyNo,
					description: item.description,
					amount: item.amount,
					conditionOfPpe: item.conditionOfPpe,
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(propertyTransferReportItems).values(rows)
			}
		}

		return this.get(ptrId)
	}

	async remove(id: number) {
		const ptrId = Number(id)
		const [ptr] = await this.db
			.select()
			.from(propertyTransferReports)
			.where(eq(propertyTransferReports.id, ptrId))
			.limit(1)

		if (!ptr) throw new NotFoundException("Property transfer report not found")

		await this.db.delete(propertyTransferReports).where(eq(propertyTransferReports.id, ptr.id))
		return { ok: true, ptrNo: ptr.ptrNo }
	}

	private async _withItems(ptr: typeof propertyTransferReports.$inferSelect): Promise<PTROutput> {
		const items = await this.db
			.select()
			.from(propertyTransferReportItems)
			.where(eq(propertyTransferReportItems.ptrId, ptr.id))
			.orderBy(propertyTransferReportItems.lineNo)

		return {
			id: ptr.id,
			ptrNo: ptr.ptrNo,
			entityName: ptr.entityName ?? "",
			fundCluster: ptr.fundCluster ?? "",
			fromAccountableOfficerAgencyFundCluster: ptr.fromAccountableOfficerAgencyFundCluster ?? "",
			toAccountableOfficerAgencyFundCluster: ptr.toAccountableOfficerAgencyFundCluster ?? "",
			ptrDate: ptr.ptrDate?.toISOString() ?? "",
			transferType: ptr.transferType ?? "",
			othersSpecify: ptr.othersSpecify ?? "",
			reasonForTransfer: ptr.reasonForTransfer ?? "",
			approvedBySig: ptr.approvedBySig ?? "",
			approvedByName: ptr.approvedByName ?? "",
			approvedByDesignation: ptr.approvedByDesignation ?? "",
			approvedByDate: ptr.approvedByDate?.toISOString() ?? "",
			releasedIssuedBySig: ptr.releasedIssuedBySig ?? "",
			releasedIssuedByName: ptr.releasedIssuedByName ?? "",
			releasedIssuedByDesignation: ptr.releasedIssuedByDesignation ?? "",
			releasedIssuedByDate: ptr.releasedIssuedByDate?.toISOString() ?? "",
			receivedBySig: ptr.receivedBySig ?? "",
			receivedByName: ptr.receivedByName ?? "",
			receivedByDesignation: ptr.receivedByDesignation ?? "",
			receivedByDate: ptr.receivedByDate?.toISOString() ?? "",
			items: items.map(item => ({
				id: item.id,
				lineNo: item.lineNo,
				dateAcquired: item.dateAcquired?.toISOString() ?? "",
				propertyNo: item.propertyNo ?? "",
				description: item.description ?? "",
				amount: item.amount,
				conditionOfPpe: item.conditionOfPpe ?? "",
			})),
			status: ptr.status,
			createdAt: ptr.createdAt?.toISOString() ?? "",
			updatedAt: ptr.updatedAt?.toISOString() ?? "",
			createdById: ptr.createdById ?? "",
			approvedById: ptr.approvedById ?? "",
		}
	}
}
