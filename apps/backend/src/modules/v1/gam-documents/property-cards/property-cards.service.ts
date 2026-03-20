import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { items, propertyCardEntries, propertyCards } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type PropertyCardOutput = V1Outputs["propertyCards"]["list"][number]
type CreatePropertyCardInput = V1Inputs["propertyCards"]["create"]
type UpdatePropertyCardInput = V1Inputs["propertyCards"]["update"]

@Injectable()
export class PropertyCardsService {
	private readonly db = createDBClient()

	private async resolveInventoryItemId(stockNo: unknown): Promise<number | null> {
		if (typeof stockNo !== "string" || stockNo.trim().length === 0) return null
		const [catalogItem] = await this.db
			.select({ id: items.id })
			.from(items)
			.where(eq(items.stockNo, stockNo.trim()))
			.limit(1)
		return catalogItem?.id ?? null
	}

	async list() {
		const cards = await this.db.select().from(propertyCards).orderBy(desc(propertyCards.createdAt))

		const cardsWithEntries = await Promise.all(
			cards.map(async card => {
				const entries = await this.db
					.select()
					.from(propertyCardEntries)
					.where(eq(propertyCardEntries.propertyCardId, card.id))
					.orderBy(propertyCardEntries.lineNo)

				return {
					id: card.propertyCardNo,
					values: {
						entityName: card.entityName ?? "",
						fundCluster: card.fundCluster ?? "",
						propertyPlantEquipment: card.propertyPlantEquipment ?? "",
						propertyNumber: card.propertyNumber ?? "",
						description: card.description ?? "",
					},
					tableRows: entries.map(entry => ({
						entryDate: entry.entryDate?.toISOString().split("T")[0] ?? "",
						referenceParNo: entry.referenceParNo ?? "",
						receiptQty: entry.receiptQty,
						issueTransferDisposalQty: entry.issueTransferDisposalQty,
						issueTransferDisposalOfficeOfficer: entry.issueTransferDisposalOfficeOfficer ?? "",
						balanceQty: entry.balanceQty,
						amount: entry.amount,
						remarks: entry.remarks ?? "",
					})),
					status: card.status,
					updatedAt: card.updatedAt?.toISOString() ?? "",
					updatedBy: card.createdById ?? "",
				}
			})
		)

		return cardsWithEntries
	}

	async get(id: string) {
		const [card] = await this.db
			.select()
			.from(propertyCards)
			.where(eq(propertyCards.propertyCardNo, id))
			.limit(1)
		if (!card) throw new NotFoundException("PropertyCards record not found")

		const entries = await this.db
			.select()
			.from(propertyCardEntries)
			.where(eq(propertyCardEntries.propertyCardId, card.id))
			.orderBy(propertyCardEntries.lineNo)

		return {
			id: card.propertyCardNo,
			values: {
				entityName: card.entityName ?? "",
				fundCluster: card.fundCluster ?? "",
				propertyPlantEquipment: card.propertyPlantEquipment ?? "",
				propertyNumber: card.propertyNumber ?? "",
				description: card.description ?? "",
			},
			tableRows: entries.map(entry => ({
				entryDate: entry.entryDate?.toISOString().split("T")[0] ?? "",
				referenceParNo: entry.referenceParNo ?? "",
				receiptQty: entry.receiptQty,
				issueTransferDisposalQty: entry.issueTransferDisposalQty,
				issueTransferDisposalOfficeOfficer: entry.issueTransferDisposalOfficeOfficer ?? "",
				balanceQty: entry.balanceQty,
				amount: entry.amount,
				remarks: entry.remarks ?? "",
			})),
			status: card.status,
			updatedAt: card.updatedAt?.toISOString() ?? "",
			updatedBy: card.createdById ?? "",
		}
	}

	async create(payload: CreatePropertyCardInput): Promise<PropertyCardOutput> {
		const values = payload.values
		const tableRows = payload.tableRows

		const propertyCardNo = `PC-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`
		const stockNoCandidate = values?.propertyNumber ?? null
		const rawInventoryItemId = (payload as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: await this.resolveInventoryItemId(stockNoCandidate)

		const [created] = await this.db
			.insert(propertyCards)
			.values({
				propertyCardNo,
				inventoryItemId,
				entityName: values?.entityName ?? "",
				fundCluster: values?.fundCluster ?? "",
				propertyPlantEquipment: values?.propertyPlantEquipment ?? "",
				propertyNumber: values?.propertyNumber ?? "",
				propertyNo: propertyCardNo,
				description: values?.description ?? "",
				custodian: "",
				location: "",
				actionType: "Receipt",
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) {
			throw new Error("Failed to create property card")
		}

		if (tableRows && tableRows.length > 0) {
			const entries = tableRows.map((row, index) => ({
				propertyCardId: created.id,
				lineNo: index + 1,
				entryDate: row.entryDate ? new Date(row.entryDate) : null,
				referenceParNo: row.referenceParNo ?? "",
				receiptQty: row.receiptQty ?? "0",
				issueTransferDisposalQty: row.issueTransferDisposalQty ?? "0",
				issueTransferDisposalOfficeOfficer: row.issueTransferDisposalOfficeOfficer ?? "",
				balanceQty: row.balanceQty ?? "0",
				amount: row.amount ?? "0",
				remarks: row.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))

			await this.db.insert(propertyCardEntries).values(entries)
		}

		return this.get(created.propertyCardNo)
	}

	async update(input: UpdatePropertyCardInput): Promise<PropertyCardOutput> {
		const propertyCardNo = input.id
		const [card] = await this.db
			.select()
			.from(propertyCards)
			.where(eq(propertyCards.propertyCardNo, propertyCardNo))
			.limit(1)

		if (!card) {
			throw new NotFoundException("PropertyCards record not found")
		}

		const values = input.values
		const tableRows = input.tableRows
		const stockNoCandidate = values?.propertyNumber ?? card.propertyNumber ?? card.propertyNo
		const rawInventoryItemId = (input as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: await this.resolveInventoryItemId(stockNoCandidate)

		await this.db
			.update(propertyCards)
			.set({
				inventoryItemId,
				entityName: values?.entityName ?? card.entityName,
				fundCluster: values?.fundCluster ?? card.fundCluster,
				propertyPlantEquipment: values?.propertyPlantEquipment ?? card.propertyPlantEquipment,
				propertyNumber: values?.propertyNumber ?? card.propertyNumber,
				description: values?.description ?? card.description,
				status: "Submitted",
				updatedAt: new Date(),
			})
			.where(eq(propertyCards.id, card.id))

		if (tableRows) {
			await this.db
				.delete(propertyCardEntries)
				.where(eq(propertyCardEntries.propertyCardId, card.id))

			if (tableRows.length > 0) {
				const entries = tableRows.map((row, index) => ({
					propertyCardId: card.id,
					lineNo: index + 1,
					entryDate: row.entryDate ? new Date(row.entryDate) : null,
					referenceParNo: row.referenceParNo ?? "",
					receiptQty: row.receiptQty ?? "0",
					issueTransferDisposalQty: row.issueTransferDisposalQty ?? "0",
					issueTransferDisposalOfficeOfficer: row.issueTransferDisposalOfficeOfficer ?? "",
					balanceQty: row.balanceQty ?? "0",
					amount: row.amount ?? "0",
					remarks: row.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))

				await this.db.insert(propertyCardEntries).values(entries)
			}
		}

		return this.get(propertyCardNo)
	}

	async remove(propertyCardNo: string) {
		const [card] = await this.db
			.select()
			.from(propertyCards)
			.where(eq(propertyCards.propertyCardNo, propertyCardNo))
			.limit(1)

		if (!card) {
			throw new NotFoundException("PropertyCards record not found")
		}

		await this.db.delete(propertyCards).where(eq(propertyCards.id, card.id))
		return { ok: true, propertyCardNo }
	}
}
