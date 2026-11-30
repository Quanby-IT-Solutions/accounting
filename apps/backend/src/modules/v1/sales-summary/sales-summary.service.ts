import { BadRequestException, Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm"
import PDFDocument from "pdfkit"

import { createDBClient } from "@repo/db/client"
import {
	companies,
	customers,
	refundTransactions,
	salesDiscounts,
	salesInvoices,
	salesReturns,
} from "@repo/db/schema"
import { schemaCapability } from "@repo/db/schema-capability"

import { displayBusinessDate } from "./business-date"
import { requireReadingActor } from "./reading-access"
import {
	buildSalesSummary,
	type SalesSummaryFigures,
	type SummaryAdjustment,
	type SummaryInvoice,
} from "./sales-summary"
import {
	statutoryBookLines,
	type StatutoryAllocation,
	type StatutoryBook,
	type StatutoryBookInvoice,
} from "./statutory-book"

const REPORTABLE_STATUSES = ["posted", "paid", "partially_paid", "refunded", "voided"] as const

export type SalesSummaryReport = SalesSummaryFigures & {
	companyName: string
	latestBusinessDate: string | null
}

type LoadedInvoice = StatutoryBookInvoice &
	SummaryInvoice & {
		id: number
	}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

function paddedEnd(to: string) {
	const end = new Date(`${to}T23:59:59.999+08:00`)
	end.setUTCDate(end.getUTCDate() + 2)
	return end
}

@Injectable()
export class SalesSummaryService {
	private readonly db = createDBClient()

	async salesSummary(
		actorId: string,
		input: { from: string; to: string },
		mode: "read" | "write"
	): Promise<SalesSummaryReport> {
		if (input.from > input.to) throw new BadRequestException("The period end is before the start.")
		const actor = await requireReadingActor(actorId, mode)
		const loaded = await this.load(actor.companyId, input.to)
		const summary = buildSalesSummary({
			from: input.from,
			to: input.to,
			invoices: loaded.invoices,
			adjustments: loaded.adjustments,
		})
		return {
			...summary,
			companyName: loaded.companyName,
			latestBusinessDate: loaded.latestBusinessDate,
		}
	}

	async statutoryBook(
		actorId: string,
		input: { book: StatutoryBook; from?: string | null; to?: string | null }
	) {
		if (input.from && input.to && input.from > input.to)
			throw new BadRequestException("The period end is before the start.")
		const actor = await requireReadingActor(actorId, "read")
		const to = input.to || "9999-12-31"
		const loaded = await this.load(actor.companyId, to)
		return statutoryBookLines(input.book, loaded.invoices, { from: input.from, to: input.to })
	}

	async salesSummaryPdf(
		actorId: string,
		input: { from: string; to: string; title: string; fileName: string }
	) {
		const report = await this.salesSummary(actorId, input, "read")
		const contentBase64 = await renderPdf(report, input.title)
		return { fileName: input.fileName, contentBase64 }
	}

	private async load(companyId: string, to: string) {
		const end = paddedEnd(to)
		const [company] = await this.db
			.select({ legalName: companies.legalName, tradeName: companies.tradeName })
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		const invoiceRows = await this.db
			.select({
				id: salesInvoices.id,
				transactionDate: salesInvoices.transactionDate,
				invoiceNo: salesInvoices.invoiceNo,
				receiptNo: salesInvoices.receiptNo,
				status: salesInvoices.status,
				grossAmount: salesInvoices.grossAmount,
				vatableAmount: salesInvoices.vatableAmount,
				vatExemptAmount: salesInvoices.vatExemptAmount,
				zeroRatedAmount: salesInvoices.zeroRatedAmount,
				outputVatAmount: salesInvoices.outputVatAmount,
				netAmount: salesInvoices.netAmount,
				discountAmount: salesInvoices.discountAmount,
				scPwdDiscount: salesInvoices.scPwdDiscount,
				beneficiaryIdType: salesInvoices.beneficiaryIdType,
				beneficiaryIdNo: salesInvoices.beneficiaryIdNo,
				discountBeneficiaryName: salesInvoices.discountBeneficiaryName,
				oscaPwdIdNo: salesInvoices.oscaPwdIdNo,
				statutoryDiscountBreakdown: salesInvoices.statutoryDiscountBreakdown,
				customerTin: customers.tin,
			})
			.from(salesInvoices)
			.leftJoin(customers, eq(customers.id, salesInvoices.customerId))
			.where(
				and(
					eq(salesInvoices.companyId, companyId),
					inArray(salesInvoices.status, [...REPORTABLE_STATUSES]),
					lte(salesInvoices.transactionDate, end)
				)
			)
			.orderBy(asc(salesInvoices.transactionDate), asc(salesInvoices.id))
		const ids = invoiceRows.map(row => row.id)
		const [allocations, discountRows, returnRows, refundRows] = await Promise.all([
			this.groupAllocations(ids),
			ids.length
				? this.db
						.select({
							id: salesDiscounts.id,
							salesInvoiceId: salesDiscounts.salesInvoiceId,
							reversalOfId: salesDiscounts.reversalOfId,
							discountType: salesDiscounts.discountType,
							beneficiaryName: salesDiscounts.beneficiaryName,
							beneficiaryIdNo: salesDiscounts.beneficiaryIdNo,
							amount: salesDiscounts.amount,
						})
						.from(salesDiscounts)
						.where(inArray(salesDiscounts.salesInvoiceId, ids))
				: Promise.resolve([]),
			this.db
				.select({ at: salesReturns.returnedAt, amount: salesReturns.returnAmount })
				.from(salesReturns)
				.innerJoin(salesInvoices, eq(salesReturns.salesInvoiceId, salesInvoices.id))
				.where(and(eq(salesInvoices.companyId, companyId), lte(salesReturns.returnedAt, end))),
			this.db
				.select({ at: refundTransactions.refundedAt, amount: refundTransactions.refundAmount })
				.from(refundTransactions)
				.innerJoin(salesInvoices, eq(refundTransactions.salesInvoiceId, salesInvoices.id))
				.where(
					and(eq(salesInvoices.companyId, companyId), lte(refundTransactions.refundedAt, end))
				),
		])
		const reversed = new Set(
			discountRows.flatMap(row => (row.reversalOfId ? [row.reversalOfId] : []))
		)
		const discountsByInvoice = new Map<number, LoadedInvoice["salesDiscounts"]>()
		for (const row of discountRows) {
			if (row.reversalOfId || reversed.has(row.id)) continue
			const list = discountsByInvoice.get(row.salesInvoiceId) ?? []
			list.push({
				discountType: row.discountType,
				beneficiaryName: row.beneficiaryName,
				beneficiaryIdNo: row.beneficiaryIdNo,
				amount: row.amount,
			})
			discountsByInvoice.set(row.salesInvoiceId, list)
		}
		const invoices: LoadedInvoice[] = invoiceRows.map(row => ({
			id: row.id,
			transactionAt: row.transactionDate,
			invoiceNo: row.invoiceNo,
			receiptNo: row.receiptNo,
			status: row.status,
			grossAmount: row.grossAmount,
			vatableAmount: row.vatableAmount,
			vatExemptAmount: row.vatExemptAmount,
			zeroRatedAmount: row.zeroRatedAmount,
			outputVatAmount: row.outputVatAmount,
			netAmount: row.netAmount,
			discountAmount: row.discountAmount,
			scPwdDiscount: row.scPwdDiscount,
			beneficiaryIdType: row.beneficiaryIdType,
			beneficiaryIdNo: row.beneficiaryIdNo,
			beneficiaryName: row.discountBeneficiaryName,
			oscaPwdIdNo: row.oscaPwdIdNo,
			customerTin: row.customerTin,
			breakdown: row.statutoryDiscountBreakdown,
			groupAllocations: allocations.get(row.id) ?? null,
			salesDiscounts: discountsByInvoice.get(row.id) ?? [],
		}))
		const adjustments: SummaryAdjustment[] = [
			...returnRows.map(row => ({ kind: "return" as const, at: row.at, amount: row.amount })),
			...refundRows.map(row => ({ kind: "refund" as const, at: row.at, amount: row.amount })),
		]
		let latestBusinessDate: string | null = null
		for (const invoice of invoices) {
			if (invoice.status === "voided") continue
			const date = displayBusinessDate(invoice.transactionAt)
			if (date && (!latestBusinessDate || date > latestBusinessDate)) latestBusinessDate = date
		}
		return {
			companyName: company?.legalName?.trim() || company?.tradeName?.trim() || "Company",
			invoices,
			adjustments,
			latestBusinessDate,
		}
	}

	private async groupAllocations(ids: number[]) {
		const allocations = new Map<number, StatutoryAllocation[]>()
		if (!ids.length) return allocations
		if (!(await schemaCapability(this.db)).birFunctional) return allocations
		const rows = rowsOf<{
			id: number
			allocation: { allocations?: StatutoryAllocation[] } | string | null
		}>(
			await this.db.execute(sql`
				SELECT id, group_discount_allocation AS allocation
				FROM sales_invoice
				WHERE id IN (${sql.join(
					ids.map(id => sql`${id}`),
					sql`, `
				)})
			`)
		)
		for (const row of rows) {
			let allocation = row.allocation
			if (typeof allocation === "string") {
				try {
					allocation = JSON.parse(allocation) as { allocations?: StatutoryAllocation[] }
				} catch {
					allocation = null
				}
			}
			if (allocation?.allocations?.length) allocations.set(row.id, allocation.allocations)
		}
		return allocations
	}
}

function renderPdf(report: SalesSummaryReport, title: string) {
	const lines: Array<[string, string]> = [
		["Period", `${report.periodStart} to ${report.periodEnd}`],
		["Beginning SI no.", report.beginningSiNo ?? "—"],
		["Ending SI no.", report.endingSiNo ?? "—"],
		["Gross sales", report.grossSales],
		["VATable sales", report.vatableSales],
		["VAT", report.outputVat],
		["VAT-exempt sales", report.vatExemptSales],
		["Zero-rated sales", report.zeroRatedSales],
		["Senior Citizen discount", report.seniorCitizenDiscount],
		["PWD discount", report.pwdDiscount],
		["NAAC discount", report.naacDiscount],
		["Solo Parent discount", report.soloParentDiscount],
		["MOV discount", report.movDiscount],
		["Returns", report.returns],
		["Voids", report.voids],
		["Refunds", report.refunds],
		["Net sales", report.netSales],
		["Accumulated grand total", report.accumulatedGrandTotal],
	]
	return new Promise<string>((resolve, reject) => {
		const doc = new PDFDocument({ size: "A4", margin: 48 })
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
		doc.on("error", reject)
		doc.fontSize(14).text(report.companyName)
		doc.moveDown(0.25)
		doc.fontSize(12).text(title)
		doc.moveDown()
		for (const [label, value] of lines) {
			doc.fontSize(10).text(`${label}: ${value}`)
		}
		doc.moveDown()
		doc.fontSize(8).text("Quanby Computerized Accounting System")
		doc.end()
	})
}
