import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common"
import { eq, sql } from "drizzle-orm"
import PDFDocument from "pdfkit"

import { createDBClient } from "@repo/db/client"
import { companies } from "@repo/db/schema"
import { isMissingSchemaError } from "@repo/db/schema-capability"

import {
	resolveCompanyBranchScope,
	type CompanyBranchScope,
} from "@/common/security/company-branch-scope"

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

export type SalesSummaryReport = SalesSummaryFigures & {
	companyName: string
	latestBusinessDate: string | null
}

type LoadedInvoice = StatutoryBookInvoice &
	SummaryInvoice & {
		id: number
	}

function field(row: Record<string, unknown>, name: string) {
	if (name in row) return row[name]
	const lower = name.toLowerCase()
	return lower in row ? row[lower] : undefined
}

function textField(value: unknown) {
	if (value === null || value === undefined) return null
	return String(value)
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
		const scope = await resolveCompanyBranchScope(actor, { write: mode === "write" }, this.db)
		const loaded = await this.load(scope, input.to)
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
		const scope = await resolveCompanyBranchScope(actor, {}, this.db)
		const loaded = await this.load(scope, to)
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

	private async load(scope: Pick<CompanyBranchScope, "companyId" | "branchId">, to: string) {
		const { companyId, branchId } = scope
		const end = paddedEnd(to)
		const [company] = await this.db
			.select({ legalName: companies.legalName, tradeName: companies.tradeName })
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		const invoiceColumns = await this.tableColumns("sales_invoice")
		if (branchId !== null && !invoiceColumns.has("branch_id"))
			throw new ForbiddenException(
				"Branch-attributed invoice evidence is required for this report."
			)
		const customerColumns = await this.tableColumns("customers")
		const invoiceRows = rowsOf<Record<string, unknown>>(
			await this.db.execute(sql`
				SELECT ${sql.raw(postedInvoiceSelect(invoiceColumns, customerColumns))}
				FROM sales_invoice
				LEFT JOIN customers ON customers.id = sales_invoice.customer_id
				WHERE sales_invoice.company_id = ${companyId}
					${branchId === null ? sql`` : sql`AND sales_invoice.branch_id=${branchId}`}
					AND sales_invoice.status::text IN ('posted', 'paid', 'partially_paid', 'refunded', 'voided')
					AND sales_invoice.transaction_date <= ${end}
				ORDER BY sales_invoice.transaction_date ASC, sales_invoice.id ASC
			`)
		)
		const ids = invoiceRows.map(row => Number(field(row, "id"))).filter(id => id > 0)
		const [allocations, discountRows, returnRows, refundRows] = await Promise.all([
			this.groupAllocations(ids, invoiceColumns),
			this.discountRows(ids),
			this.adjustmentRows("sales_returns", "return_amount", "returned_at", companyId, end, ids),
			this.adjustmentRows(
				"refund_transactions",
				"refund_amount",
				"refunded_at",
				companyId,
				end,
				ids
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
		const invoices: LoadedInvoice[] = invoiceRows.map(row => {
			const id = Number(field(row, "id"))
			return {
				id,
				transactionAt: field(row, "transactionDate") as Date | string | null,
				invoiceNo: textField(field(row, "invoiceNo")),
				receiptNo: textField(field(row, "receiptNo")),
				status: textField(field(row, "status")) ?? "",
				grossAmount: textField(field(row, "grossAmount")),
				vatableAmount: textField(field(row, "vatableAmount")),
				vatExemptAmount: textField(field(row, "vatExemptAmount")),
				zeroRatedAmount: textField(field(row, "zeroRatedAmount")),
				outputVatAmount: textField(field(row, "outputVatAmount")),
				netAmount: textField(field(row, "netAmount")),
				discountAmount: textField(field(row, "discountAmount")),
				scPwdDiscount: textField(field(row, "scPwdDiscount")),
				beneficiaryIdType: textField(field(row, "beneficiaryIdType")),
				beneficiaryIdNo: textField(field(row, "beneficiaryIdNo")),
				beneficiaryName: textField(field(row, "discountBeneficiaryName")),
				oscaPwdIdNo: textField(field(row, "oscaPwdIdNo")),
				customerTin: textField(field(row, "customerTin")),
				breakdown: field(row, "statutoryDiscountBreakdown") as LoadedInvoice["breakdown"],
				groupAllocations: allocations.get(id) ?? null,
				salesDiscounts: discountsByInvoice.get(id) ?? [],
			}
		})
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

	private async groupAllocations(ids: number[], invoiceColumns: ReadonlySet<string>) {
		const allocations = new Map<number, StatutoryAllocation[]>()
		if (!ids.length || !invoiceColumns.has("group_discount_allocation")) return allocations
		const rows = await this.optionalRows<{
			id: number
			allocation: { allocations?: StatutoryAllocation[] } | string | null
		}>(sql`
			SELECT id, group_discount_allocation AS allocation
			FROM sales_invoice
			WHERE id IN (${sql.join(
				ids.map(id => sql`${id}`),
				sql`, `
			)})
		`)
		for (const row of rows) {
			let allocation = row.allocation
			if (typeof allocation === "string") {
				try {
					allocation = JSON.parse(allocation) as { allocations?: StatutoryAllocation[] }
				} catch {
					allocation = null
				}
			}
			if (Array.isArray(allocation?.allocations) && allocation.allocations.length)
				allocations.set(row.id, allocation.allocations)
		}
		return allocations
	}

	private async discountRows(ids: number[]) {
		if (!ids.length) return []
		const columns = await this.tableColumns("sales_discounts")
		if (!columns.has("sales_invoice_id") || !columns.has("discount_type")) return []
		return this.optionalRows<{
			id: number
			salesInvoiceId: number
			reversalOfId: number | null
			discountType: string
			beneficiaryName: string | null
			beneficiaryIdNo: string | null
			amount: string | null
		}>(sql`
			SELECT
				id,
				sales_invoice_id AS "salesInvoiceId",
				${sql.raw(columns.has("reversal_of_id") ? "reversal_of_id" : "NULL")} AS "reversalOfId",
				discount_type AS "discountType",
				${sql.raw(columns.has("beneficiary_name") ? "beneficiary_name" : "NULL")} AS "beneficiaryName",
				${sql.raw(columns.has("beneficiary_id_no") ? "beneficiary_id_no" : "NULL")} AS "beneficiaryIdNo",
				${sql.raw(columns.has("amount") ? "amount" : "NULL")} AS amount
			FROM sales_discounts
			WHERE sales_invoice_id IN (${sql.join(
				ids.map(id => sql`${id}`),
				sql`, `
			)})
		`)
	}

	private async adjustmentRows(
		table: "sales_returns" | "refund_transactions",
		amountColumn: "return_amount" | "refund_amount",
		dateColumn: "returned_at" | "refunded_at",
		companyId: string,
		end: Date,
		invoiceIds: number[]
	) {
		if (!invoiceIds.length) return []
		const columns = await this.tableColumns(table)
		if (!columns.has("sales_invoice_id") || !columns.has(amountColumn) || !columns.has(dateColumn))
			return []
		return this.optionalRows<{ at: Date | string | null; amount: string | null }>(sql`
			SELECT adjustment.${sql.raw(dateColumn)} AS at, adjustment.${sql.raw(amountColumn)} AS amount
			FROM ${sql.raw(table)} AS adjustment
			INNER JOIN sales_invoice ON sales_invoice.id = adjustment.sales_invoice_id
			WHERE sales_invoice.company_id = ${companyId}
				AND sales_invoice.id IN (${sql.join(
					invoiceIds.map(id => sql`${id}`),
					sql`, `
				)})
				AND adjustment.${sql.raw(dateColumn)} <= ${end}
		`)
	}

	private async tableColumns(table: string) {
		const rows = await this.optionalRows<{ column: string }>(sql`
			SELECT column_name AS column
			FROM information_schema.columns
			WHERE table_schema = current_schema() AND table_name = ${table}
		`)
		return new Set(rows.map(row => row.column).filter(Boolean))
	}

	private async optionalRows<T>(query: ReturnType<typeof sql>) {
		try {
			return rowsOf<T>(await this.db.execute(query))
		} catch (error) {
			if (isMissingSchemaError(error)) return []
			throw error
		}
	}
}

const INVOICE_FIELDS = [
	["id", "id"],
	["transaction_date", "transactionDate"],
	["invoice_no", "invoiceNo"],
	["receipt_no", "receiptNo"],
	["status", "status"],
	["gross_amount", "grossAmount"],
	["vatable_amount", "vatableAmount"],
	["vat_exempt_amount", "vatExemptAmount"],
	["zero_rated_amount", "zeroRatedAmount"],
	["output_vat_amount", "outputVatAmount"],
	["net_amount", "netAmount"],
	["discount_amount", "discountAmount"],
	["sc_pwd_discount", "scPwdDiscount"],
	["beneficiary_id_type", "beneficiaryIdType"],
	["beneficiary_id_no", "beneficiaryIdNo"],
	["discount_beneficiary_name", "discountBeneficiaryName"],
	["osca_pwd_id_no", "oscaPwdIdNo"],
	["statutory_discount_breakdown", "statutoryDiscountBreakdown"],
] as const

/** Select only columns that exist. Extra series columns are ignored; a missing optional column stays null. */
export function postedInvoiceSelect(
	invoiceColumns: ReadonlySet<string>,
	customerColumns: ReadonlySet<string>
) {
	const fields = INVOICE_FIELDS.map(([column, alias]) =>
		invoiceColumns.has(column) ? `sales_invoice."${column}" AS "${alias}"` : `NULL AS "${alias}"`
	)
	fields.push(
		customerColumns.has("tin") ? `customers.tin AS "customerTin"` : `NULL AS "customerTin"`
	)
	return fields.join(", ")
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
		doc.fontSize(8).text("Quanby E-Invoicing")
		doc.end()
	})
}
