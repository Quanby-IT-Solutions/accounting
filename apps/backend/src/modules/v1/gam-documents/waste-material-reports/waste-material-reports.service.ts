import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { wasteMaterialReportItems, wasteMaterialReports } from "@repo/db/schema"

// ── Types ─────────────────────────────────────────────────────────────────────

interface WmrItemInput {
	lineNo?: number
	item: string
	quantity: string | number
	description?: string
	recordOfSales?: string
	officialReceiptNo?: string
	saleDate?: string | Date | null
	amount?: string | number
}

interface WmrCreateInput {
	wmrNo: string
	schoolStorageName?: string
	reportDate?: string | Date | null
	sourceProcess: string
	wasteType: string
	quantity: string | number
	assessedValue: string | number
	disposition: string
	referenceDoc?: string
	status?: string
	items?: WmrItemInput[]
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class WasteMaterialReportsService {
	private readonly db = createDBClient()

	// ── List all reports (with items) ────────────────────────────────────────
	async list() {
		const reports = await this.db
			.select()
			.from(wasteMaterialReports)
			.orderBy(desc(wasteMaterialReports.createdAt))

		const items = await this.db.select().from(wasteMaterialReportItems)

		return reports.map(r => ({
			...r,
			items: items
				.filter(i => i.wasteMaterialReportId === r.id)
				.sort((a, b) => a.lineNo - b.lineNo),
		}))
	}

	// ── Get single report (with items) ───────────────────────────────────────
	async get(id: number) {
		const [row] = await this.db
			.select()
			.from(wasteMaterialReports)
			.where(eq(wasteMaterialReports.id, id))
			.limit(1)

		if (!row) throw new NotFoundException("Waste Material Report not found")

		const items = await this.db
			.select()
			.from(wasteMaterialReportItems)
			.where(eq(wasteMaterialReportItems.wasteMaterialReportId, id))
			.orderBy(wasteMaterialReportItems.lineNo)

		return { ...row, items }
	}

	// ── Get items for a report ───────────────────────────────────────────────
	async getItems(id: number) {
		await this.get(id) // ensure parent exists
		return this.db
			.select()
			.from(wasteMaterialReportItems)
			.where(eq(wasteMaterialReportItems.wasteMaterialReportId, id))
			.orderBy(wasteMaterialReportItems.lineNo)
	}

	// ── Create report + items ────────────────────────────────────────────────
	async create(payload: Record<string, unknown>) {
		const { items, ...reportFields } = (payload as unknown) as WmrCreateInput & { items?: WmrItemInput[] }

		if (!reportFields.wmrNo?.trim()) throw new BadRequestException("wmrNo is required")
		if (!reportFields.sourceProcess?.trim()) throw new BadRequestException("sourceProcess is required")
		if (!reportFields.wasteType?.trim()) throw new BadRequestException("wasteType is required")
		if (!reportFields.disposition?.trim()) throw new BadRequestException("disposition is required")

		const now = new Date()

		const [created] = await this.db
			.insert(wasteMaterialReports)
			.values({
				wmrNo: reportFields.wmrNo,
				schoolStorageName: reportFields.schoolStorageName ?? null,
				reportDate: reportFields.reportDate ? new Date(reportFields.reportDate as string) : null,
				sourceProcess: reportFields.sourceProcess,
				wasteType: reportFields.wasteType,
				quantity: String(reportFields.quantity ?? "0"),
				assessedValue: String(reportFields.assessedValue ?? "0"),
				disposition: reportFields.disposition,
				referenceDoc: reportFields.referenceDoc ?? null,
				status: (reportFields.status as string) ?? "Draft",
				createdAt: now,
				updatedAt: now,
			})
			.returning()

		if (!created) {
			throw new BadRequestException("Failed to create Waste Material Report")
		}

		if (items && items.length > 0) {
			await this.db.insert(wasteMaterialReportItems).values(
				items.map((item, idx) => ({
					wasteMaterialReportId: created.id,
					lineNo: item.lineNo ?? idx + 1,
					item: item.item,
					quantity: String(item.quantity ?? "0"),
					description: item.description ?? null,
					recordOfSales: item.recordOfSales ?? null,
					officialReceiptNo: item.officialReceiptNo ?? null,
					saleDate: item.saleDate ? new Date(item.saleDate as string) : null,
					amount: String(item.amount ?? "0"),
					createdAt: now,
					updatedAt: now,
				})),
			)
		}

		return this.get(created.id)
	}

	// ── Update report + replace items ────────────────────────────────────────
	async update(id: number, payload: Record<string, unknown>) {
		await this.get(id) // ensure exists

		const { items, ...reportFields } = payload as Partial<WmrCreateInput> & { items?: WmrItemInput[] }
		const now = new Date()

		const [updated] = await this.db
			.update(wasteMaterialReports)
			.set({
				...(reportFields.schoolStorageName !== undefined && { schoolStorageName: reportFields.schoolStorageName }),
				...(reportFields.reportDate !== undefined && {
					reportDate: reportFields.reportDate ? new Date(reportFields.reportDate as string) : null,
				}),
				...(reportFields.sourceProcess !== undefined && { sourceProcess: reportFields.sourceProcess }),
				...(reportFields.wasteType !== undefined && { wasteType: reportFields.wasteType }),
				...(reportFields.quantity !== undefined && { quantity: String(reportFields.quantity) }),
				...(reportFields.assessedValue !== undefined && { assessedValue: String(reportFields.assessedValue) }),
				...(reportFields.disposition !== undefined && { disposition: reportFields.disposition }),
				...(reportFields.referenceDoc !== undefined && { referenceDoc: reportFields.referenceDoc ?? null }),
				...(reportFields.status !== undefined && { status: reportFields.status }),
				updatedAt: now,
			})
			.where(eq(wasteMaterialReports.id, id))
			.returning()

		// Replace items if provided
		if (Array.isArray(items)) {
			await this.db
				.delete(wasteMaterialReportItems)
				.where(eq(wasteMaterialReportItems.wasteMaterialReportId, id))

			if (items.length > 0) {
				await this.db.insert(wasteMaterialReportItems).values(
					items.map((item, idx) => ({
						wasteMaterialReportId: id,
						lineNo: item.lineNo ?? idx + 1,
						item: item.item,
						quantity: String(item.quantity ?? "0"),
						description: item.description ?? null,
						recordOfSales: item.recordOfSales ?? null,
						officialReceiptNo: item.officialReceiptNo ?? null,
						saleDate: item.saleDate ? new Date(item.saleDate as string) : null,
						amount: String(item.amount ?? "0"),
						createdAt: now,
						updatedAt: now,
					})),
				)
			}
		}

		if (!updated) {
			throw new NotFoundException("Waste Material Report not found after update")
		}
		return this.get(updated.id)
	}

	// ── Update status only ────────────────────────────────────────────────────
	async updateStatus(id: number, status: string, note?: string) {
		const allowed = ["Draft", "Submitted", "Approved", "Closed", "Returned", "Cancelled"]
		if (!allowed.includes(status)) {
			throw new BadRequestException(`Invalid status. Allowed: ${allowed.join(", ")}`)
		}

		await this.get(id) // ensure exists

		const [updated] = await this.db
			.update(wasteMaterialReports)
			.set({ status, updatedAt: new Date() })
			.where(eq(wasteMaterialReports.id, id))
			.returning()

		return updated
	}

	// ── Delete report (cascades items via FK) ────────────────────────────────
	async remove(id: number) {
		await this.get(id)
		await this.db.delete(wasteMaterialReports).where(eq(wasteMaterialReports.id, id))
		return { ok: true, id }
	}
}