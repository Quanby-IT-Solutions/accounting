import { BadRequestException, Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, sql } from "drizzle-orm"

import {
	adjustmentSeriesFor,
	documentTypesForReport,
	formatAdjustmentInvoiceDate,
	type AdjustmentReportType,
} from "@repo/contracts/src/adjustment-series"
import { taxSplitForReturnedLine } from "@/modules/v1/adjustment-documents/adjustment-tax-split"
import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	branches,
	companies,
	glJournalEntries,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	users,
} from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	buildAdjustmentSummaryCsv,
	buildAdjustmentSummaryPdfBase64,
	type AdjustmentSummary,
} from "./adjustment-summary.document"
import { adjustmentCoversIssuedAt, shiftIsoDate } from "./adjustment-summary-period"

type Query = V1Inputs["adjustmentSummary"]["get"]
type Summary = V1Outputs["adjustmentSummary"]["get"]

function money(value: unknown) {
	const amount = Number(value ?? 0)
	return (Number.isFinite(amount) ? amount : 0).toFixed(2)
}

function add(left: string, right: string) {
	return (Number(left) + Number(right)).toFixed(2)
}

function text(value: unknown) {
	return typeof value === "string" && value.trim() ? value.trim() : "—"
}

function snapshotObject(value: unknown) {
	return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function manilaStamp(date: Date) {
	return new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).format(date)
}

@Injectable()
export class AdjustmentSummaryService {
	private readonly db = createDBClient()

	async get(input: Query, actorId: string): Promise<Summary> {
		if (input.from > input.to)
			throw new BadRequestException("The start date cannot be after the end date.")
		const actor = await requireCompanyActor(actorId)
		const companyId = actor.companyId
		const reportType = input.adjustmentType && input.adjustmentType !== "all" ? input.adjustmentType : null
		const documentTypes = reportType ? documentTypesForReport(reportType as AdjustmentReportType) : null

		const [company] = await this.db
			.select({
				legalName: companies.legalName,
				tin: companies.tin,
				address: companies.businessAddress,
			})
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company) throw new BadRequestException("Company workspace access is required.")
		const [actorRow] = await this.db
			.select({ name: users.name, fullname: users.fullname })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)

		const branchRows = await this.db
			.select({ id: branches.id, code: branches.code, name: branches.name })
			.from(branches)
			.where(eq(branches.companyId, companyId))
			.orderBy(asc(branches.code))

		const filters = [
			eq(adjustmentDocuments.companyId, companyId),
			sql`${adjustmentDocuments.issuedAt}::date BETWEEN ${shiftIsoDate(input.from, -1)}::date AND ${shiftIsoDate(input.to, 1)}::date`,
			documentTypes ? inArray(adjustmentDocuments.documentType, documentTypes) : undefined,
			input.branchId ? eq(adjustmentDocuments.branchId, input.branchId) : undefined,
		].filter(Boolean)
		const issued = await this.db
			.select({
				documentNo: adjustmentDocuments.documentNo,
				documentType: adjustmentDocuments.documentType,
				sourceModule: adjustmentDocuments.sourceModule,
				sourceRecordId: adjustmentDocuments.sourceRecordId,
				issuedAt: adjustmentDocuments.issuedAt,
				originalDocumentNo: adjustmentDocuments.originalDocumentNo,
				originalInvoiceId: adjustmentDocuments.originalSalesInvoiceId,
				originalSnapshot: adjustmentDocuments.originalSnapshot,
				adjustmentSnapshot: adjustmentDocuments.adjustmentSnapshot,
				issuedById: adjustmentDocuments.issuedById,
				journalId: adjustmentDocuments.canonicalJournalEntryId,
			})
			.from(adjustmentDocuments)
			.where(and(...filters))
			.orderBy(asc(adjustmentDocuments.issuedAt), asc(adjustmentDocuments.id))
		const documents = issued.filter(document =>
			adjustmentCoversIssuedAt(document.issuedAt, input.from, input.to)
		)

		const invoiceIds = Array.from(new Set(documents.map(row => row.originalInvoiceId)))
		const invoices = invoiceIds.length
			? await this.db
					.select({
						id: salesInvoices.id,
						vatableAmount: salesInvoices.vatableAmount,
						vatExemptAmount: salesInvoices.vatExemptAmount,
						zeroRatedAmount: salesInvoices.zeroRatedAmount,
						outputVatAmount: salesInvoices.outputVatAmount,
						netAmount: salesInvoices.netAmount,
					})
					.from(salesInvoices)
					.where(and(eq(salesInvoices.companyId, companyId), inArray(salesInvoices.id, invoiceIds)))
			: []
		const invoiceMap = new Map(invoices.map(row => [row.id, row]))
		const journalIds = documents
			.map(row => row.journalId)
			.filter((id): id is number => typeof id === "number")
		const journals = journalIds.length
			? await this.db
					.select({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
					.from(glJournalEntries)
					.where(
						and(eq(glJournalEntries.companyId, companyId), inArray(glJournalEntries.id, journalIds))
					)
			: []
		const journalMap = new Map(journals.map(row => [row.id, row.referenceNo]))
		const userIds = Array.from(
			new Set(documents.map(row => row.issuedById).filter((id): id is string => Boolean(id)))
		)
		const preparers = userIds.length
			? await this.db
					.select({ id: users.id, name: users.name, fullname: users.fullname })
					.from(users)
					.where(inArray(users.id, userIds))
			: []
		const preparerMap = new Map(
			preparers.map(row => [row.id, row.fullname?.trim() || row.name || row.id])
		)
		const returnIds = documents
			.filter(document => document.documentType === "sales_return")
			.map(document => Number(document.sourceRecordId))
			.filter(id => Number.isInteger(id) && id > 0)
		const returnRows = returnIds.length
			? await this.db
					.select({
						id: salesReturns.id,
						lineId: salesReturns.salesInvoiceLineId,
						returnAmount: salesReturns.returnAmount,
						outputVatAmount: salesReturns.outputVatAmount,
					})
					.from(salesReturns)
					.where(inArray(salesReturns.id, returnIds))
			: []
		const lineIds = returnRows
			.map(row => row.lineId)
			.filter((id): id is number => typeof id === "number")
		const lineRows = lineIds.length
			? await this.db
					.select({
						id: salesInvoiceLines.id,
						taxType: salesInvoiceLines.taxType,
						outputVatAmount: salesInvoiceLines.outputVatAmount,
					})
					.from(salesInvoiceLines)
					.where(inArray(salesInvoiceLines.id, lineIds))
			: []
		const lineMap = new Map(lineRows.map(row => [row.id, row]))
		const returnSplit = new Map(
			returnRows.map(row => {
				const line = row.lineId ? lineMap.get(row.lineId) : undefined
				return [
					row.id,
					taxSplitForReturnedLine({
						taxType: line?.taxType,
						lineOutputVat: line?.outputVatAmount,
						returnAmount: row.returnAmount,
						outputVat: row.outputVatAmount,
					}),
				] as const
			})
		)

		const rows = documents.map(document => {
			const original = snapshotObject(document.originalSnapshot)
			const adjustment = snapshotObject(document.adjustmentSnapshot)
			const customer = snapshotObject(original.customer)
			const storedBreakdown = snapshotObject(adjustment.taxBreakdown)
			const lineSplit =
				document.documentType === "sales_return"
					? returnSplit.get(Number(document.sourceRecordId))
					: undefined
			const breakdown = lineSplit ?? storedBreakdown
			const invoice = invoiceMap.get(document.originalInvoiceId)
			const series = adjustmentSeriesFor(document.documentType)
			const total = money(
				lineSplit?.total ?? storedBreakdown.total ?? adjustment.adjustmentAmount ?? invoice?.netAmount
			)
			const net = Number(invoice?.netAmount ?? 0)
			const share = net ? Number(total) / net : 1
			const portion = (stored: unknown, fallback: string | number | null | undefined) =>
				lineSplit
					? money(stored)
					: stored !== undefined && stored !== null
						? money(stored)
						: money(Number(fallback ?? 0) * share)
			return {
				adjustmentSn: document.documentNo,
				date: formatAdjustmentInvoiceDate(document.issuedAt),
				type: series?.title ?? document.documentType,
				referenceInvoiceNo: document.originalDocumentNo,
				invoiceDate: formatAdjustmentInvoiceDate(
					typeof original.transactionDate === "string" ? original.transactionDate : null
				),
				customer: text(customer.name),
				tin: text(customer.tin),
				reason: text(adjustment.reason),
				vatable: portion(breakdown.vatable, invoice?.vatableAmount),
				vat: portion(breakdown.vat, invoice?.outputVatAmount),
				exempt: portion(breakdown.exempt, invoice?.vatExemptAmount),
				zeroRated: portion(breakdown.zeroRated, invoice?.zeroRatedAmount),
				totalAmount: total,
				reversalJournal: text(
					adjustment.journalReference ??
						(document.journalId ? journalMap.get(document.journalId) : null)
				),
				preparedBy: text(document.issuedById ? preparerMap.get(document.issuedById) : null),
			}
		})
		const totals = rows.reduce(
			(sum, row) => ({
				vatable: add(sum.vatable, row.vatable),
				vat: add(sum.vat, row.vat),
				exempt: add(sum.exempt, row.exempt),
				zeroRated: add(sum.zeroRated, row.zeroRated),
				totalAmount: add(sum.totalAmount, row.totalAmount),
			}),
			{ vatable: "0.00", vat: "0.00", exempt: "0.00", zeroRated: "0.00", totalAmount: "0.00" }
		)
		const summary: AdjustmentSummary = {
			header: {
				taxpayerName: company.legalName,
				tin: company.tin,
				address: company.address,
				period: `${input.from} to ${input.to}`,
				generatedAt: manilaStamp(new Date()),
				user: actorRow?.fullname?.trim() || actorRow?.name || actorId,
			},
			branches: branchRows.map(row => ({ id: row.id, code: row.code, name: row.name })),
			rows,
			totals,
		}
		return summary
	}

	async export(input: V1Inputs["adjustmentSummary"]["export"], actorId: string) {
		const summary = await this.get(
			{
				from: input.from,
				to: input.to,
				adjustmentType: input.adjustmentType,
				branchId: input.branchId,
			},
			actorId
		)
		const stamp = input.from.replaceAll("-", "")
		if (input.format === "csv") {
			return {
				filename: `summary-of-adjustments-${stamp}.csv`,
				contentType: "text/csv;charset=utf-8",
				body: buildAdjustmentSummaryCsv(summary),
			}
		}
		return {
			filename: `summary-of-adjustments-${stamp}.pdf`,
			contentType: "application/pdf",
			body: await buildAdjustmentSummaryPdfBase64(summary),
		}
	}
}
