import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"

import { adjustmentSeriesByType } from "@repo/contracts/src/adjustment-series"
import {
	normalizeSellerBranchCode,
	statutoryBookForClassification,
} from "@repo/contracts/bir-functional"
import { createDBClient } from "@repo/db/client"
import {
	branchDocumentSeries,
	customers,
	documentSeries,
	offlineNumberBlocks,
	offlineNumberUsage,
	salesInvoices,
} from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

@Injectable()
export class EinvoiceFunctionalService {
	private readonly db = createDBClient()

	constructor(private readonly invoices: SalesInvoiceOfficialReceiptService) {}

	async statutoryBook(input: V1Inputs["einvoiceFunctional"]["statutoryBook"], actorId: string) {
		if (input.from > input.to) throw new BadRequestException("The period end is before the start.")
		const companyId = (await requireCompanyActor(actorId)).companyId
		const ready = (await schemaCapability(this.db)).birFunctional
		const rows = await this.db
			.select({
				invoice: salesInvoices,
				customerTin: customers.tin,
			})
			.from(salesInvoices)
			.leftJoin(customers, eq(customers.id, salesInvoices.customerId))
			.where(
				and(
					eq(salesInvoices.companyId, companyId),
					inArray(salesInvoices.status, ["posted", "paid", "partially_paid"]),
					gte(salesInvoices.transactionDate, new Date(`${input.from}T00:00:00+08:00`)),
					lte(salesInvoices.transactionDate, new Date(`${input.to}T23:59:59+08:00`))
				)
			)
			.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
		const report: V1Outputs["einvoiceFunctional"]["statutoryBook"] = []
		for (const row of rows) {
			const invoice = row.invoice
			const rawDate = invoice.transactionDate
			const date =
				rawDate instanceof Date
					? rawDate.toISOString().slice(0, 10)
					: String(rawDate ?? "").slice(0, 10)
			const invoiceNo = invoice.invoiceNo || invoice.receiptNo
			const allocation = ready ? await this.groupAllocation(invoice.id) : null
			if (allocation?.allocations.length) {
				for (const beneficiary of allocation.allocations) {
					if (statutoryBookForClassification(beneficiary.classification) !== input.book) continue
					report.push({
						transactionDate: date,
						beneficiaryName: beneficiary.name,
						idNo: beneficiary.idNo,
						tin: beneficiary.tin,
						invoiceNo,
						grossSales: beneficiary.shareInclusive,
						vatExemptAmount: beneficiary.vatExemptAmount,
						discount: beneficiary.discount,
						net: beneficiary.net,
					})
				}
				continue
			}
			if (statutoryBookForClassification(invoice.beneficiaryIdType ?? "") !== input.book) continue
			report.push({
				transactionDate: date,
				beneficiaryName: invoice.discountBeneficiaryName || "Beneficiary",
				idNo: invoice.beneficiaryIdNo || invoice.oscaPwdIdNo || "",
				tin: row.customerTin,
				invoiceNo,
				grossSales: invoice.grossAmount,
				vatExemptAmount: invoice.vatExemptAmount,
				discount: invoice.scPwdDiscount,
				net: invoice.netAmount,
			})
		}
		return report
	}

	async manualInvoices(input: V1Inputs["einvoiceFunctional"]["manualInvoices"], actorId: string) {
		const companyId = (await requireCompanyActor(actorId)).companyId
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const from = input?.from
		const to = input?.to
		if (from && to && from > to)
			throw new BadRequestException("The period end is before the start.")
		const rows = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, companyId),
					sql`manual_serial IS NOT NULL`,
					from ? gte(salesInvoices.transactionDate, new Date(`${from}T00:00:00+08:00`)) : undefined,
					to ? lte(salesInvoices.transactionDate, new Date(`${to}T23:59:59+08:00`)) : undefined
				)
			)
			.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
		const details = await this.manualDetails(rows.map(row => row.id))
		return rows.map(row => ({
			id: row.id,
			invoiceNo: row.invoiceNo || row.receiptNo,
			manualSerial: details.get(row.id)?.manualSerial || "",
			downtimeReason: details.get(row.id)?.downtimeReason ?? null,
			downtimeFrom: details.get(row.id)?.downtimeFrom ?? null,
			downtimeTo: details.get(row.id)?.downtimeTo ?? null,
			transactionDate: row.transactionDate ? row.transactionDate.toISOString().slice(0, 10) : null,
			status: row.status,
			grossAmount: row.grossAmount,
			netAmount: row.netAmount,
		}))
	}

	async reserveOfflineBlock(
		input: V1Inputs["einvoiceFunctional"]["reserveOfflineBlock"],
		actorId: string
	) {
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const companyId = (await requireCompanyActor(actorId)).companyId
		const branchCode = normalizeSellerBranchCode(input.branchCode)
		if (!branchCode) throw new BadRequestException("Branch code must be exactly five digits.")
		return this.db.transaction(async tx => {
			const [series] = await tx
				.select()
				.from(documentSeries)
				.where(
					and(
						eq(documentSeries.companyId, companyId),
						eq(documentSeries.documentType, input.documentType),
						eq(documentSeries.isPrimary, true),
						eq(documentSeries.isActive, true)
					)
				)
				.limit(1)
				.for("update")
			if (!series) throw new NotFoundException("No active company series is available to reserve.")
			const start = Number(series.nextNo)
			const end = start + input.size - 1
			if (end > Number(series.endNo))
				throw new BadRequestException("The company series does not have enough unused numbers.")
			await tx
				.update(documentSeries)
				.set({ nextNo: end + 1, updatedAt: new Date() })
				.where(eq(documentSeries.id, series.id))
			const [block] = await tx
				.insert(offlineNumberBlocks)
				.values({
					companyId,
					branchCode,
					deviceId: input.deviceId,
					documentType: input.documentType,
					prefix: series.prefix,
					startNo: start,
					endNo: end,
					nextNo: start,
				})
				.returning()
			if (!block) throw new BadRequestException("The number block was not reserved.")
			await tx.insert(offlineNumberUsage).values(
				Array.from({ length: input.size }, (_unused, index) => ({
					blockId: block.id,
					numberValue: start + index,
					status: "unused",
				}))
			)
			return {
				id: block.id,
				deviceId: block.deviceId,
				branchCode: block.branchCode,
				documentType: block.documentType,
				startNo: start,
				endNo: end,
				nextNo: start,
				unused: input.size,
			}
		})
	}

	async offlineBlocks(actorId: string) {
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const companyId = (await requireCompanyActor(actorId)).companyId
		const blocks = await this.db
			.select()
			.from(offlineNumberBlocks)
			.where(eq(offlineNumberBlocks.companyId, companyId))
			.orderBy(desc(offlineNumberBlocks.id))
		const usage = blocks.length
			? await this.db
					.select({
						blockId: offlineNumberUsage.blockId,
						unused: sql<number>`count(*) filter (where ${offlineNumberUsage.status} = 'unused')`,
					})
					.from(offlineNumberUsage)
					.where(
						inArray(
							offlineNumberUsage.blockId,
							blocks.map(block => block.id)
						)
					)
					.groupBy(offlineNumberUsage.blockId)
			: []
		const unusedByBlock = new Map(usage.map(row => [row.blockId, Number(row.unused)]))
		return blocks.map(block => ({
			id: block.id,
			deviceId: block.deviceId,
			branchCode: block.branchCode,
			documentType: block.documentType,
			startNo: Number(block.startNo),
			endNo: Number(block.endNo),
			nextNo: Number(block.nextNo),
			unused: unusedByBlock.get(block.id) ?? 0,
		}))
	}

	async saveBranchSeries(
		input: V1Inputs["einvoiceFunctional"]["saveBranchSeries"],
		actorId: string
	) {
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const companyId = (await requireCompanyActor(actorId)).companyId
		const branchCode = normalizeSellerBranchCode(input.branchCode)
		if (!branchCode || branchCode === "00000")
			throw new BadRequestException(
				"Choose a five-digit branch code. 00000 stays on the existing company series."
			)
		if (input.startNo > input.nextNo || input.nextNo > input.endNo)
			throw new BadRequestException("The next number must sit inside the branch range.")
		const [current] = await this.db
			.select()
			.from(branchDocumentSeries)
			.where(
				and(
					eq(branchDocumentSeries.companyId, companyId),
					eq(branchDocumentSeries.branchCode, branchCode),
					eq(branchDocumentSeries.documentType, input.documentType),
					eq(branchDocumentSeries.isActive, true)
				)
			)
			.limit(1)
		if (current && input.nextNo < Number(current.nextNo))
			throw new BadRequestException("The next branch number cannot go backwards.")
		const adjustmentSeries = adjustmentSeriesByType(input.documentType)
		const values = {
			prefix: adjustmentSeries?.prefix ?? input.prefix?.trim() ?? "",
			startNo: current ? Number(current.startNo) : input.startNo,
			nextNo: input.nextNo,
			endNo: input.endNo,
			updatedAt: new Date(),
		}
		try {
			const [saved] = current
				? await this.db
						.update(branchDocumentSeries)
						.set(values)
						.where(eq(branchDocumentSeries.id, current.id))
						.returning()
				: await this.db
						.insert(branchDocumentSeries)
						.values({
							companyId,
							branchCode,
							documentType: input.documentType,
							...values,
						})
						.returning()
			if (!saved) throw new BadRequestException("The branch series was not saved.")
			return {
				id: saved.id,
				branchCode: saved.branchCode,
				documentType: saved.documentType,
				prefix: saved.prefix,
				startNo: Number(saved.startNo),
				nextNo: Number(saved.nextNo),
				endNo: Number(saved.endNo),
			}
		} catch (error) {
			const code = (error as { code?: string; cause?: { code?: string } }).code
			const cause = (error as { cause?: { code?: string } }).cause?.code
			if (code === "23505" || cause === "23505")
				throw new ConflictException("An active series already exists for this branch and document.")
			throw error
		}
	}

	async branchSeries(actorId: string) {
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const companyId = (await requireCompanyActor(actorId)).companyId
		const rows = await this.db
			.select()
			.from(branchDocumentSeries)
			.where(
				and(eq(branchDocumentSeries.companyId, companyId), eq(branchDocumentSeries.isActive, true))
			)
			.orderBy(branchDocumentSeries.branchCode)
		return rows.map(row => ({
			id: row.id,
			branchCode: row.branchCode,
			documentType: row.documentType,
			prefix: row.prefix,
			startNo: Number(row.startNo),
			nextNo: Number(row.nextNo),
			endNo: Number(row.endNo),
		}))
	}

	private async groupAllocation(invoiceId: number) {
		const row = rowsOf<{
			allocation: {
				allocations: {
					name: string
					idNo: string
					tin: string | null
					signature: string | null
					classification: string
					shareInclusive: string
					vatExemptAmount: string
					discount: string
					net: string
				}[]
			} | null
		}>(
			await this.db.execute(sql`
				SELECT group_discount_allocation AS allocation FROM sales_invoice WHERE id = ${invoiceId} LIMIT 1
			`)
		)[0]
		return row?.allocation ?? null
	}

	private async manualDetails(ids: number[]) {
		const details = new Map<
			number,
			{
				manualSerial: string | null
				downtimeReason: string | null
				downtimeFrom: string | null
				downtimeTo: string | null
			}
		>()
		if (!ids.length) return details
		const rows = rowsOf<{
			id: number
			manualSerial: string | null
			downtimeReason: string | null
			downtimeFrom: string | null
			downtimeTo: string | null
		}>(
			await this.db.execute(sql`
				SELECT id, manual_serial AS "manualSerial", downtime_reason AS "downtimeReason",
					downtime_from::text AS "downtimeFrom", downtime_to::text AS "downtimeTo"
				FROM sales_invoice WHERE id IN (${sql.join(
					ids.map(id => sql`${id}`),
					sql`, `
				)})
			`)
		)
		for (const row of rows) details.set(row.id, row)
		return details
	}

	async schemaStatus() {
		return schemaCapability(this.db)
	}

	sendReceipt(paymentId: number, actorId: string) {
		return this.invoices.deliverPaymentReceipt(paymentId, actorId)
	}

	sendToBuyer(id: number, actorId: string) {
		return this.invoices.deliverBuyerCopy(id, actorId, false)
	}

	publicInvoice(token: string) {
		return this.invoices.publicBuyerInvoice(token)
	}

	publicInvoicePdf(token: string) {
		return this.invoices.publicBuyerInvoicePdf(token)
	}
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}
