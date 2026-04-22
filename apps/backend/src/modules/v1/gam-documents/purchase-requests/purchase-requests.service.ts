import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { purchaseRequestItems, purchaseRequests } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type PROutput = V1Outputs["purchaseRequests"]["list"][number]
type CreatePRInput = V1Inputs["purchaseRequests"]["create"]
type UpdatePRInput = V1Inputs["purchaseRequests"]["update"]

interface Meta {
	requestedBy?: string
	designation?: string
	approvedBy?: string
	ppmpNo?: string
	appNo?: string
	appItemId?: string
	appItemCode?: string
	allocationReferenceNo?: string
	fundReleaseReferenceNo?: string
	releasedBudgetAmount?: string
	reservedAmount?: string
}

function parseMeta(remarks: string | null | undefined): Meta {
	if (!remarks) return {}
	try {
		return JSON.parse(remarks) as Meta
	} catch {
		return {}
	}
}

function serializeMeta(meta: Meta): string {
	return JSON.stringify(meta)
}

@Injectable()
export class PurchaseRequestsService {
	private readonly db = createDBClient()

	async list(): Promise<PROutput[]> {
		const prs = await this.db
			.select()
			.from(purchaseRequests)
			.orderBy(desc(purchaseRequests.createdAt))

		return Promise.all(prs.map(pr => this._withItems(pr)))
	}

	async get(prNo: string): Promise<PROutput> {
		const [pr] = await this.db
			.select()
			.from(purchaseRequests)
			.where(eq(purchaseRequests.prNo, prNo))
			.limit(1)

		if (!pr) throw new NotFoundException("Purchase request not found")
		return this._withItems(pr)
	}

	async createPR(input: CreatePRInput): Promise<PROutput> {
		const prNo = `PR-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`

		const meta = serializeMeta({
			requestedBy: input.requestedBy ?? "",
			designation: input.designation ?? "",
			approvedBy: input.approvedBy ?? "",
			ppmpNo: input.ppmpNo ?? "",
			appNo: input.appNo ?? "",
			appItemId: input.appItemId ?? "",
			appItemCode: input.appItemCode ?? "",
			allocationReferenceNo: input.allocationReferenceNo ?? "",
			fundReleaseReferenceNo: input.fundReleaseReferenceNo ?? "",
			releasedBudgetAmount: input.releasedBudgetAmount ?? "",
			reservedAmount: input.reservedAmount ?? "",
		})

		const [created] = await this.db
			.insert(purchaseRequests)
			.values({
				prNo,
				projectTitle: input.projectTitle,
				purpose: input.purpose,
				entityName: input.entityName,
				fundCluster: input.fundCluster,
				fundSource: input.fundSource,
				fundType: input.fundType,
				officeSection: input.officeSection,
				responsibilityCenterCode: input.responsibilityCenterCode ?? "",
				remarks: meta,
				status: "Draft",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new Error("Failed to create purchase request")

		if (input.items && input.items.length > 0) {
			const rows = input.items.map((item, index) => ({
				purchaseRequestId: created.id,
				lineNo: index + 1,
				stockNo: item.stockNo ?? "",
				unit: item.unit ?? "",
				itemDescription: item.description,
				quantity: item.quantity,
				unitCost: item.unitCost,
				totalCost: String(Number(item.quantity) * Number(item.unitCost)),
				remarks: item.remarks ?? "",
				createdAt: new Date(),
				updatedAt: new Date(),
			}))
			await this.db.insert(purchaseRequestItems).values(rows)
		}

		return this.get(prNo)
	}

	async updatePR(input: UpdatePRInput): Promise<PROutput> {
		const [pr] = await this.db
			.select()
			.from(purchaseRequests)
			.where(eq(purchaseRequests.prNo, input.id))
			.limit(1)

		if (!pr) throw new NotFoundException("Purchase request not found")

		const existingMeta = parseMeta(pr.remarks)
		const newMeta = serializeMeta({
			requestedBy: input.requestedBy ?? existingMeta.requestedBy ?? "",
			designation: input.designation ?? existingMeta.designation ?? "",
			approvedBy: input.approvedBy ?? existingMeta.approvedBy ?? "",
			ppmpNo: input.ppmpNo ?? existingMeta.ppmpNo ?? "",
			appNo: input.appNo ?? existingMeta.appNo ?? "",
			appItemId: input.appItemId ?? existingMeta.appItemId ?? "",
			appItemCode: input.appItemCode ?? existingMeta.appItemCode ?? "",
			allocationReferenceNo:
				input.allocationReferenceNo ?? existingMeta.allocationReferenceNo ?? "",
			fundReleaseReferenceNo:
				input.fundReleaseReferenceNo ?? existingMeta.fundReleaseReferenceNo ?? "",
			releasedBudgetAmount:
				input.releasedBudgetAmount ?? existingMeta.releasedBudgetAmount ?? "",
			reservedAmount: input.reservedAmount ?? existingMeta.reservedAmount ?? "",
		})

		await this.db
			.update(purchaseRequests)
			.set({
				projectTitle: input.projectTitle ?? pr.projectTitle,
				purpose: input.purpose ?? pr.purpose,
				entityName: input.entityName ?? pr.entityName,
				fundCluster: input.fundCluster ?? pr.fundCluster,
				fundSource: input.fundSource ?? pr.fundSource,
				fundType: input.fundType ?? pr.fundType,
				officeSection: input.officeSection ?? pr.officeSection,
				responsibilityCenterCode: input.responsibilityCenterCode ?? pr.responsibilityCenterCode,
				remarks: newMeta,
				status: input.status ?? pr.status,
				updatedAt: new Date(),
			})
			.where(eq(purchaseRequests.id, pr.id))

		if (input.items) {
			await this.db
				.delete(purchaseRequestItems)
				.where(eq(purchaseRequestItems.purchaseRequestId, pr.id))

			if (input.items.length > 0) {
				const rows = input.items.map((item, index) => ({
					purchaseRequestId: pr.id,
					lineNo: index + 1,
					stockNo: item.stockNo ?? "",
					unit: item.unit ?? "",
					itemDescription: item.description,
					quantity: item.quantity,
					unitCost: item.unitCost,
					totalCost: String(Number(item.quantity) * Number(item.unitCost)),
					remarks: item.remarks ?? "",
					createdAt: new Date(),
					updatedAt: new Date(),
				}))
				await this.db.insert(purchaseRequestItems).values(rows)
			}
		}

		return this.get(input.id)
	}

	async removePR(prNo: string) {
		const [pr] = await this.db
			.select()
			.from(purchaseRequests)
			.where(eq(purchaseRequests.prNo, prNo))
			.limit(1)

		if (!pr) throw new NotFoundException("Purchase request not found")

		await this.db.delete(purchaseRequests).where(eq(purchaseRequests.id, pr.id))
		return { ok: true, prNo }
	}

	private async _withItems(pr: typeof purchaseRequests.$inferSelect): Promise<PROutput> {
		const items = await this.db
			.select()
			.from(purchaseRequestItems)
			.where(eq(purchaseRequestItems.purchaseRequestId, pr.id))
			.orderBy(purchaseRequestItems.lineNo)

		const meta = parseMeta(pr.remarks)

		return {
			id: pr.prNo,
			prNo: pr.prNo,
			projectTitle: pr.projectTitle,
			purpose: pr.purpose,
			entityName: pr.entityName,
			fundCluster: pr.fundCluster,
			fundSource: pr.fundSource,
			fundType: pr.fundType,
			officeSection: pr.officeSection,
			responsibilityCenterCode: pr.responsibilityCenterCode ?? "",
			requestedBy: meta.requestedBy ?? "",
			designation: meta.designation ?? "",
			approvedBy: meta.approvedBy ?? "",
			ppmpNo: meta.ppmpNo ?? "",
			appNo: meta.appNo ?? "",
			appItemId: meta.appItemId ?? "",
			appItemCode: meta.appItemCode ?? "",
			allocationReferenceNo: meta.allocationReferenceNo ?? "",
			fundReleaseReferenceNo: meta.fundReleaseReferenceNo ?? "",
			releasedBudgetAmount: meta.releasedBudgetAmount ?? "",
			reservedAmount: meta.reservedAmount ?? "",
				items: items.map(item => ({
					id: item.id,
					lineNo: item.lineNo,
					stockNo: item.stockNo ?? "",
					unit: item.unit ?? "",
					description: item.itemDescription ?? "",
					quantity: item.quantity,
					unitCost: item.unitCost,
					totalCost: item.totalCost,
					remarks: item.remarks ?? "",
				})),
			status: pr.status,
			createdAt: pr.createdAt?.toISOString() ?? "",
			updatedAt: pr.updatedAt?.toISOString() ?? "",
		}
	}
}
