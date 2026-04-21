import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"
import * as ExcelJS from "exceljs"
import type { Response } from "express"
import PDFDocument from "pdfkit"

import { createDBClient } from "@repo/db/client"
import { items, spcEntries, spcReports } from "@repo/db/schema"

// ── Types ─────────────────────────────────────────────────────────────────────

interface SpcEntryInput {
	lineNo?: number
	entryDate?: string | Date | null
	reference?: string
	receiptQty?: string | number
	receiptUnitCost?: string | number
	receiptTotalCost?: string | number
	itemNo?: string
	issueTransferDisposalQty?: string | number
	issueTransferDisposalOfficeOfficer?: string
	balanceQty?: string | number
	amount?: string | number
	remarks?: string
}

interface SpcCreateInput {
	spcNo: string
	itemCode: string
	itemName: string
	warehouse: string
	stockNo?: string
	unit?: string
	unitCost?: string | number
	onHandQty?: string | number
	status?: string
	entityName?: string
	fundCluster?: string
	semiExpendableProperty?: string
	semiExpendablePropertyNumber?: string
	description?: string
	entries?: SpcEntryInput[]
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(val: Date | string | null | undefined): string {
	if (!val) return "-"
	try {
		return new Date(val).toLocaleDateString("en-PH")
	} catch {
		return String(val)
	}
}

function fmtCurrency(val: string | number | null | undefined): string {
	if (!val) return "₱0.00"
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(val))
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class SpcReportsService {
	private readonly db = createDBClient()

	private async resolveInventoryItemId(itemCode: unknown): Promise<number | null> {
		if (typeof itemCode !== "string" || itemCode.trim().length === 0) return null
		const [catalogItem] = await this.db
			.select({ id: items.id })
			.from(items)
			.where(eq(items.stockNo, itemCode.trim()))
			.limit(1)
		return catalogItem?.id ?? null
	}

	// ── List ──────────────────────────────────────────────────────────────────
	async list() {
		const reports = await this.db.select().from(spcReports).orderBy(desc(spcReports.createdAt))
		const entries = await this.db.select().from(spcEntries)
		return reports.map(r => ({
			...r,
			entries: entries.filter(e => e.spcId === r.id).sort((a, b) => a.lineNo - b.lineNo),
		}))
	}

	// ── Get single ────────────────────────────────────────────────────────────
	async get(id: number) {
		const [row] = await this.db.select().from(spcReports).where(eq(spcReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("SPC Report not found")
		const entries = await this.db
			.select()
			.from(spcEntries)
			.where(eq(spcEntries.spcId, id))
			.orderBy(spcEntries.lineNo)
		return { ...row, entries }
	}

	// ── Get entries ───────────────────────────────────────────────────────────
	async getEntries(id: number) {
		await this.get(id)
		return this.db
			.select()
			.from(spcEntries)
			.where(eq(spcEntries.spcId, id))
			.orderBy(spcEntries.lineNo)
	}

	// ── Create ────────────────────────────────────────────────────────────────
	async create(payload: Record<string, unknown>) {
		const { entries, ...reportFields } = payload as unknown as SpcCreateInput & {
			entries?: SpcEntryInput[]
		}
		if (!reportFields.spcNo?.trim()) throw new BadRequestException("spcNo is required")
		if (!reportFields.itemCode?.trim()) throw new BadRequestException("itemCode is required")
		if (!reportFields.itemName?.trim()) throw new BadRequestException("itemName is required")
		if (!reportFields.warehouse?.trim()) throw new BadRequestException("warehouse is required")
		const now = new Date()
		const rawInventoryItemId = (payload as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: await this.resolveInventoryItemId(reportFields.itemCode)
		const [created] = await this.db
			.insert(spcReports)
			.values({
				spcNo: reportFields.spcNo,
				inventoryItemId,
				itemCode: reportFields.itemCode,
				itemName: reportFields.itemName,
				warehouse: reportFields.warehouse,
				stockNo: reportFields.stockNo ?? null,
				unit: reportFields.unit ?? null,
				unitCost: String(reportFields.unitCost ?? "0"),
				onHandQty: String(reportFields.onHandQty ?? "0"),
				status: reportFields.status ?? "Draft",
				entityName: reportFields.entityName ?? null,
				fundCluster: reportFields.fundCluster ?? null,
				semiExpendableProperty: reportFields.semiExpendableProperty ?? null,
				semiExpendablePropertyNumber: reportFields.semiExpendablePropertyNumber ?? null,
				description: reportFields.description ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to create SPC Report")
		if (entries && entries.length > 0) {
			await this.db.insert(spcEntries).values(
				entries.map((entry, idx) => ({
					spcId: created.id,
					lineNo: entry.lineNo ?? idx + 1,
					entryDate: entry.entryDate ? new Date(entry.entryDate as string) : null,
					reference: entry.reference ?? null,
					receiptQty: String(entry.receiptQty ?? "0"),
					receiptUnitCost: String(entry.receiptUnitCost ?? "0"),
					receiptTotalCost: String(entry.receiptTotalCost ?? "0"),
					itemNo: entry.itemNo ?? null,
					issueTransferDisposalQty: String(entry.issueTransferDisposalQty ?? "0"),
					issueTransferDisposalOfficeOfficer: entry.issueTransferDisposalOfficeOfficer ?? null,
					balanceQty: String(entry.balanceQty ?? "0"),
					amount: String(entry.amount ?? "0"),
					remarks: entry.remarks ?? null,
					createdAt: now,
					updatedAt: now,
				}))
			)
		}
		return this.get(created.id)
	}

	// ── Update ────────────────────────────────────────────────────────────────
	async update(id: number, payload: Record<string, unknown>) {
		const existingReport = await this.get(id)
		const { entries, ...reportFields } = payload as Partial<SpcCreateInput> & {
			entries?: SpcEntryInput[]
		}
		const now = new Date()
		const rawInventoryItemId = (payload as Record<string, unknown>).inventoryItemId
		const inventoryItemId =
			typeof rawInventoryItemId === "number"
				? rawInventoryItemId
				: reportFields.itemCode !== undefined
					? await this.resolveInventoryItemId(reportFields.itemCode)
					: ((existingReport as { inventoryItemId?: number | null }).inventoryItemId ?? null)
		const [updated] = await this.db
			.update(spcReports)
			.set({
				...(reportFields.spcNo !== undefined && { spcNo: reportFields.spcNo }),
				...(inventoryItemId !== undefined && { inventoryItemId }),
				...(reportFields.itemCode !== undefined && { itemCode: reportFields.itemCode }),
				...(reportFields.itemName !== undefined && { itemName: reportFields.itemName }),
				...(reportFields.warehouse !== undefined && { warehouse: reportFields.warehouse }),
				...(reportFields.stockNo !== undefined && { stockNo: reportFields.stockNo ?? null }),
				...(reportFields.unit !== undefined && { unit: reportFields.unit ?? null }),
				...(reportFields.unitCost !== undefined && { unitCost: String(reportFields.unitCost) }),
				...(reportFields.onHandQty !== undefined && { onHandQty: String(reportFields.onHandQty) }),
				...(reportFields.status !== undefined && { status: reportFields.status }),
				...(reportFields.entityName !== undefined && {
					entityName: reportFields.entityName ?? null,
				}),
				...(reportFields.fundCluster !== undefined && {
					fundCluster: reportFields.fundCluster ?? null,
				}),
				...(reportFields.semiExpendableProperty !== undefined && {
					semiExpendableProperty: reportFields.semiExpendableProperty ?? null,
				}),
				...(reportFields.semiExpendablePropertyNumber !== undefined && {
					semiExpendablePropertyNumber: reportFields.semiExpendablePropertyNumber ?? null,
				}),
				...(reportFields.description !== undefined && {
					description: reportFields.description ?? null,
				}),
				updatedAt: now,
			})
			.where(eq(spcReports.id, id))
			.returning()
		if (Array.isArray(entries)) {
			await this.db.delete(spcEntries).where(eq(spcEntries.spcId, id))
			if (entries.length > 0) {
				await this.db.insert(spcEntries).values(
					entries.map((entry, idx) => ({
						spcId: id,
						lineNo: entry.lineNo ?? idx + 1,
						entryDate: entry.entryDate ? new Date(entry.entryDate as string) : null,
						reference: entry.reference ?? null,
						receiptQty: String(entry.receiptQty ?? "0"),
						receiptUnitCost: String(entry.receiptUnitCost ?? "0"),
						receiptTotalCost: String(entry.receiptTotalCost ?? "0"),
						itemNo: entry.itemNo ?? null,
						issueTransferDisposalQty: String(entry.issueTransferDisposalQty ?? "0"),
						issueTransferDisposalOfficeOfficer: entry.issueTransferDisposalOfficeOfficer ?? null,
						balanceQty: String(entry.balanceQty ?? "0"),
						amount: String(entry.amount ?? "0"),
						remarks: entry.remarks ?? null,
						createdAt: now,
						updatedAt: now,
					}))
				)
			}
		}
		if (!updated) throw new NotFoundException("SPC Report not found after update")
		return this.get(updated.id)
	}

	// ── Update status ─────────────────────────────────────────────────────────
	async updateStatus(id: number, status: string, _note?: string) {
		const allowed = ["Draft", "Submitted", "Approved", "Closed", "Returned", "Cancelled"]
		if (!allowed.includes(status))
			throw new BadRequestException(`Invalid status. Allowed: ${allowed.join(", ")}`)
		await this.get(id)
		const [updated] = await this.db
			.update(spcReports)
			.set({ status, updatedAt: new Date() })
			.where(eq(spcReports.id, id))
			.returning()
		return updated
	}

	// ── Delete ────────────────────────────────────────────────────────────────
	async remove(id: number) {
		await this.get(id)
		await this.db.delete(spcReports).where(eq(spcReports.id, id))
		return { ok: true, id }
	}

	// ── Export PDF ────────────────────────────────────────────────────────────
	async exportPdf(id: number, res: Response) {
		const report = await this.get(id)

		res.setHeader("Content-Type", "application/pdf")
		res.setHeader("Content-Disposition", `attachment; filename="SPC-${report.spcNo}.pdf"`)

		const doc = new PDFDocument({ margin: 40, size: "A4" })
		doc.pipe(res)

		// Title
		doc
			.fontSize(14)
			.font("Helvetica-Bold")
			.text("SEMI-EXPENDABLE PROPERTY CARD", { align: "center" })
		doc.fontSize(10).font("Helvetica").text("(SPC)", { align: "center" })
		doc.moveDown(0.5)
		doc.fontSize(9)
		doc.text(`Document No: ${report.spcNo}`, { continued: true })
		doc.text(`   Status: ${report.status}`, { align: "right" })
		doc.text(`Prepared Date: ${fmtDate(report.createdAt)}`)
		doc.moveDown(0.5)
		doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke()
		doc.moveDown(0.5)

		// Report info
		doc.fontSize(10).font("Helvetica-Bold").text("Property Information")
		doc.moveDown(0.3)
		const infoRows: [string, string][] = [
			["Entity Name", report.entityName ?? "-"],
			["Fund Cluster", report.fundCluster ?? "-"],
			["Semi-Expendable Property", report.semiExpendableProperty ?? "-"],
			["Semi-Expendable Property No.", report.semiExpendablePropertyNumber ?? "-"],
			["Item Code", report.itemCode ?? "-"],
			["Item Name", report.itemName ?? "-"],
			["Description", report.description ?? "-"],
			["Warehouse", report.warehouse ?? "-"],
			["Stock No.", report.stockNo ?? "-"],
			["Unit", report.unit ?? "-"],
			["Unit Cost", fmtCurrency(report.unitCost)],
			["On-Hand Qty", String(report.onHandQty ?? "-")],
		]
		doc.fontSize(9).font("Helvetica")
		for (const [label, value] of infoRows) {
			doc.text(`${label}:`, 40, doc.y, { continued: true, width: 200 })
			doc.text(value, { width: 315 })
		}

		// Entries table
		if (report.entries.length > 0) {
			doc.moveDown(0.5)
			doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke()
			doc.moveDown(0.5)
			doc.fontSize(10).font("Helvetica-Bold").text("Entries")
			doc.moveDown(0.3)

			// Table headers
			const colX = [40, 95, 155, 205, 255, 305, 355, 405, 455, 505]
			const headers = [
				"Date",
				"Ref",
				"Rcpt Qty",
				"Unit Cost",
				"Total",
				"Item No",
				"Issue Qty",
				"Office/Officer",
				"Bal Qty",
				"Amount",
			]
			doc.fontSize(7).font("Helvetica-Bold")
			headers.forEach((h, i) => {
				doc.text(h, colX[i] ?? 40, doc.y, { width: 50, continued: i < headers.length - 1 })
			})
			doc.moveDown(0.3)
			doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke()
			doc.moveDown(0.2)

			doc.fontSize(7).font("Helvetica")
			for (const entry of report.entries) {
				const rowY = doc.y
				const vals = [
					fmtDate(entry.entryDate),
					entry.reference ?? "-",
					String(entry.receiptQty ?? "-"),
					String(entry.receiptUnitCost ?? "-"),
					String(entry.receiptTotalCost ?? "-"),
					entry.itemNo ?? "-",
					String(entry.issueTransferDisposalQty ?? "-"),
					entry.issueTransferDisposalOfficeOfficer ?? "-",
					String(entry.balanceQty ?? "-"),
					fmtCurrency(entry.amount),
				]
				vals.forEach((v, i) => {
					doc.text(v, colX[i] ?? 40, rowY, { width: 50, continued: i < vals.length - 1 })
				})
				doc.moveDown(0.3)
			}
		}

		// Signature lines
		doc.moveDown(2)
		doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke()
		doc.moveDown(1)
		doc.fontSize(9).font("Helvetica")
		doc.text("Prepared by:", 40, doc.y, { continued: true })
		doc.text("Approved by:", { align: "right" })
		doc.moveDown(2)
		doc.moveTo(40, doc.y).lineTo(200, doc.y).stroke()
		doc.moveTo(355, doc.y).lineTo(555, doc.y).stroke()
		doc.moveDown(0.3)
		doc.text("Property Custodian", 40, doc.y, { continued: true })
		doc.text("Authorized Official", { align: "right" })

		doc.end()
	}

	// ── Export Excel ──────────────────────────────────────────────────────────
	async exportExcel(id: number, res: Response) {
		const report = await this.get(id)

		res.setHeader(
			"Content-Type",
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		)
		res.setHeader("Content-Disposition", `attachment; filename="SPC-${report.spcNo}.xlsx"`)

		const wb = new ExcelJS.Workbook()
		wb.creator = "PSMS"
		wb.created = new Date()
		const ws = wb.addWorksheet("SPC")

		// Title
		ws.mergeCells("A1:J1")
		const title = ws.getCell("A1")
		title.value = "SEMI-EXPENDABLE PROPERTY CARD (SPC)"
		title.font = { bold: true, size: 14 }
		title.alignment = { horizontal: "center" }

		ws.mergeCells("A2:J2")
		const sub = ws.getCell("A2")
		sub.value = `Document No: ${report.spcNo}   |   Status: ${report.status}   |   Date: ${fmtDate(report.createdAt)}`
		sub.alignment = { horizontal: "center" }
		sub.font = { size: 9, color: { argb: "FF666666" } }

		ws.addRow([])

		// Property info
		ws.addRow(["PROPERTY INFORMATION"]).getCell(1).font = { bold: true, size: 11 }
		const infoData: [string, string | number][] = [
			["Entity Name", report.entityName ?? ""],
			["Fund Cluster", report.fundCluster ?? ""],
			["Semi-Expendable Property", report.semiExpendableProperty ?? ""],
			["Semi-Expendable Property No.", report.semiExpendablePropertyNumber ?? ""],
			["Item Code", report.itemCode ?? ""],
			["Item Name", report.itemName ?? ""],
			["Description", report.description ?? ""],
			["Warehouse", report.warehouse ?? ""],
			["Stock No.", report.stockNo ?? ""],
			["Unit", report.unit ?? ""],
			["Unit Cost", Number(report.unitCost ?? 0)],
			["On-Hand Qty", Number(report.onHandQty ?? 0)],
		]
		for (const [label, value] of infoData) {
			const row = ws.addRow([label, value])
			row.getCell(1).font = { bold: true }
			if (label === "Unit Cost") row.getCell(2).numFmt = "₱#,##0.00"
		}

		ws.addRow([])

		// Entries table
		ws.addRow(["ENTRIES"]).getCell(1).font = { bold: true, size: 11 }
		const headerRow = ws.addRow([
			"Date",
			"Reference",
			"Receipt Qty",
			"Receipt Unit Cost",
			"Receipt Total Cost",
			"Item No.",
			"Issue / Transfer / Disposal Qty",
			"Issue / Transfer / Disposal Office / Officer",
			"Balance Qty",
			"Amount",
			"Remarks",
		])
		headerRow.eachCell(cell => {
			cell.font = { bold: true, color: { argb: "FFFFFFFF" } }
			cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16A34A" } }
			cell.border = {
				top: { style: "thin" },
				bottom: { style: "thin" },
				left: { style: "thin" },
				right: { style: "thin" },
			}
			cell.alignment = { horizontal: "center", wrapText: true }
		})

		for (const entry of report.entries) {
			const row = ws.addRow([
				fmtDate(entry.entryDate),
				entry.reference ?? "",
				Number(entry.receiptQty ?? 0),
				Number(entry.receiptUnitCost ?? 0),
				Number(entry.receiptTotalCost ?? 0),
				entry.itemNo ?? "",
				Number(entry.issueTransferDisposalQty ?? 0),
				entry.issueTransferDisposalOfficeOfficer ?? "",
				Number(entry.balanceQty ?? 0),
				Number(entry.amount ?? 0),
				entry.remarks ?? "",
			])
			row.eachCell(cell => {
				cell.border = {
					top: { style: "thin" },
					bottom: { style: "thin" },
					left: { style: "thin" },
					right: { style: "thin" },
				}
			})
			// Currency formatting for cost/amount columns
			row.getCell(4).numFmt = "₱#,##0.00"
			row.getCell(5).numFmt = "₱#,##0.00"
			row.getCell(10).numFmt = "₱#,##0.00"
		}

		// Column widths
		ws.columns = [
			{ width: 14 },
			{ width: 18 },
			{ width: 12 },
			{ width: 18 },
			{ width: 18 },
			{ width: 12 },
			{ width: 28 },
			{ width: 35 },
			{ width: 12 },
			{ width: 15 },
			{ width: 20 },
		]

		await wb.xlsx.write(res)
		res.end()
	}
}
