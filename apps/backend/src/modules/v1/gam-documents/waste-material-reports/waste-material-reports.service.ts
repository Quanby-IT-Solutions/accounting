import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"
import ExcelJS from "exceljs"
import PDFDocument from "pdfkit"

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

type ExportFile = {
	filename: string
	buffer: Buffer
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class WasteMaterialReportsService {
	private readonly db = createDBClient()

	private toIsoDate(value?: Date | string | null) {
		if (!value) return "-"
		const date = value instanceof Date ? value : new Date(value)
		if (Number.isNaN(date.getTime())) return "-"
		return date.toISOString().slice(0, 10)
	}

	private toCurrency(value?: string | number | null) {
		const numeric = Number(value ?? 0)
		return Number.isFinite(numeric)
			? new Intl.NumberFormat("en-PH", {
					style: "currency",
					currency: "PHP",
					minimumFractionDigits: 2,
					maximumFractionDigits: 2,
				}).format(numeric)
			: "PHP 0.00"
	}

	private sanitizeFilename(value: string) {
		return value.replace(/[^a-zA-Z0-9-_]+/g, "_")
	}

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

	async exportPdf(id: number): Promise<ExportFile> {
		const report = await this.get(id)
		const doc = new PDFDocument({ size: "A4", margin: 50 })
		const chunks: Uint8Array[] = []

		doc.on("data", chunk => chunks.push(chunk))

		doc.fontSize(16).text("Waste Material Report (WMR)", { align: "center" })
		doc.moveDown(1)
		doc.fontSize(10)

		const summaryRows: Array<[string, string]> = [
			["WMR No", report.wmrNo],
			["School Storage", report.schoolStorageName ?? "-"],
			["Report Date", this.toIsoDate(report.reportDate)],
			["Source Process", report.sourceProcess],
			["Waste Type", report.wasteType],
			["Quantity", String(report.quantity ?? "0")],
			["Assessed Value", this.toCurrency(report.assessedValue)],
			["Disposition", report.disposition],
			["Reference Doc", report.referenceDoc ?? "-"],
			["Status", report.status],
		]

		for (const [label, value] of summaryRows) {
			doc.font("Helvetica-Bold").text(`${label}: `, { continued: true })
			doc.font("Helvetica").text(value || "-")
		}

		doc.moveDown(1)
		doc.font("Helvetica-Bold").text("Items", { underline: true })
		doc.moveDown(0.5)

		if (report.items.length === 0) {
			doc.font("Helvetica").text("No line items.")
		} else {
			for (const item of report.items) {
				doc
					.font("Helvetica-Bold")
					.text(`Line ${item.lineNo}: ${item.item}`)
					.font("Helvetica")
					.text(`Quantity: ${item.quantity}`)
					.text(`Description: ${item.description ?? "-"}`)
					.text(`Record of Sales: ${item.recordOfSales ?? "-"}`)
					.text(`Official Receipt No: ${item.officialReceiptNo ?? "-"}`)
					.text(`Sale Date: ${this.toIsoDate(item.saleDate)}`)
					.text(`Amount: ${this.toCurrency(item.amount)}`)
					.moveDown(0.75)
			}
		}

		doc.end()

		const buffer = await new Promise<Buffer>((resolve, reject) => {
			doc.on("end", () => resolve(Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))))
			doc.on("error", reject)
		})

		return {
			filename: `${this.sanitizeFilename(report.wmrNo || `wmr-${id}`)}.pdf`,
			buffer,
		}
	}

	async exportXlsx(id: number): Promise<ExportFile> {
		const report = await this.get(id)
		const workbook = new ExcelJS.Workbook()
		workbook.creator = "PSMS"
		workbook.created = new Date()

		const summary = workbook.addWorksheet("Summary")
		summary.columns = [
			{ header: "Field", key: "field", width: 28 },
			{ header: "Value", key: "value", width: 44 },
		]

		summary.addRows([
			{ field: "WMR No", value: report.wmrNo },
			{ field: "School Storage", value: report.schoolStorageName ?? "-" },
			{ field: "Report Date", value: this.toIsoDate(report.reportDate) },
			{ field: "Source Process", value: report.sourceProcess },
			{ field: "Waste Type", value: report.wasteType },
			{ field: "Quantity", value: String(report.quantity ?? "0") },
			{ field: "Assessed Value", value: this.toCurrency(report.assessedValue) },
			{ field: "Disposition", value: report.disposition },
			{ field: "Reference Doc", value: report.referenceDoc ?? "-" },
			{ field: "Status", value: report.status },
		])

		summary.getRow(1).font = { bold: true }
		summary.views = [{ state: "frozen", ySplit: 1 }]

		const itemsSheet = workbook.addWorksheet("Items")
		itemsSheet.columns = [
			{ header: "Line No", key: "lineNo", width: 10 },
			{ header: "Item", key: "item", width: 28 },
			{ header: "Quantity", key: "quantity", width: 12 },
			{ header: "Description", key: "description", width: 32 },
			{ header: "Record of Sales", key: "recordOfSales", width: 20 },
			{ header: "Official Receipt No", key: "officialReceiptNo", width: 20 },
			{ header: "Sale Date", key: "saleDate", width: 14 },
			{ header: "Amount", key: "amount", width: 14 },
		]

		for (const item of report.items) {
			itemsSheet.addRow({
				lineNo: item.lineNo,
				item: item.item,
				quantity: String(item.quantity ?? "0"),
				description: item.description ?? "-",
				recordOfSales: item.recordOfSales ?? "-",
				officialReceiptNo: item.officialReceiptNo ?? "-",
				saleDate: this.toIsoDate(item.saleDate),
				amount: this.toCurrency(item.amount),
			})
		}

		if (report.items.length === 0) {
			itemsSheet.addRow({ item: "No line items" })
		}

		itemsSheet.getRow(1).font = { bold: true }
		itemsSheet.views = [{ state: "frozen", ySplit: 1 }]

		const arrayBuffer = await workbook.xlsx.writeBuffer()
		const buffer = Buffer.from(arrayBuffer)

		return {
			filename: `${this.sanitizeFilename(report.wmrNo || `wmr-${id}`)}.xlsx`,
			buffer,
		}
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
		const { items, ...reportFields } = payload as unknown as WmrCreateInput & {
			items?: WmrItemInput[]
		}

		if (!reportFields.wmrNo?.trim()) throw new BadRequestException("wmrNo is required")
		if (!reportFields.sourceProcess?.trim())
			throw new BadRequestException("sourceProcess is required")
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
				}))
			)
		}

		return this.get(created.id)
	}

	// ── Update report + replace items ────────────────────────────────────────
	async update(id: number, payload: Record<string, unknown>) {
		await this.get(id) // ensure exists

		const { items, ...reportFields } = payload as Partial<WmrCreateInput> & {
			items?: WmrItemInput[]
		}
		const now = new Date()

		const [updated] = await this.db
			.update(wasteMaterialReports)
			.set({
				...(reportFields.schoolStorageName !== undefined && {
					schoolStorageName: reportFields.schoolStorageName,
				}),
				...(reportFields.reportDate !== undefined && {
					reportDate: reportFields.reportDate ? new Date(reportFields.reportDate as string) : null,
				}),
				...(reportFields.sourceProcess !== undefined && {
					sourceProcess: reportFields.sourceProcess,
				}),
				...(reportFields.wasteType !== undefined && { wasteType: reportFields.wasteType }),
				...(reportFields.quantity !== undefined && { quantity: String(reportFields.quantity) }),
				...(reportFields.assessedValue !== undefined && {
					assessedValue: String(reportFields.assessedValue),
				}),
				...(reportFields.disposition !== undefined && { disposition: reportFields.disposition }),
				...(reportFields.referenceDoc !== undefined && {
					referenceDoc: reportFields.referenceDoc ?? null,
				}),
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
					}))
				)
			}
		}

		if (!updated) {
			throw new NotFoundException("Waste Material Report not found after update")
		}
		return this.get(updated.id)
	}

	// ── Update status only ────────────────────────────────────────────────────
	async updateStatus(id: number, status: string, _note?: string) {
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
