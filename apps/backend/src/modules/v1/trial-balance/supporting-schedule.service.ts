import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	apSupplierInvoices,
	apVouchers,
	customers,
	looseleafSourceDocuments,
	refundTransactions,
	salesDiscounts,
	salesInvoices,
	salesPayments,
	salesReturns,
	suppliers,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	reconcileSupportingSchedule,
	type SourceInvoice,
	type SourceMovement,
} from "./supporting-schedule.calculation"
import { cents, money } from "./trial-balance.calculation"
import { TrialBalanceService } from "./trial-balance.service"

@Injectable()
export class SupportingScheduleService {
	private readonly db = createDBClient()
	constructor(private readonly trialBalance: TrialBalanceService) {}

	async get(
		input: V1Inputs["trialBalance"]["supportingSchedule"],
		actorId: string
	): Promise<V1Outputs["trialBalance"]["supportingSchedule"]> {
		const run = await this.trialBalance.get(input.runId, actorId)
		const line = run.lines.find(row => row.id === input.lineId)
		if (!line)
			throw new NotFoundException(
				"This account line does not belong to the selected Trial Balance."
			)
		if (line.accountId === null && line.accountCode === "UNKNOWN")
			throw new BadRequestException(
				"This Trial Balance line has no identifiable ledger account. Repair its account linkage before requesting a supporting schedule."
			)
		const cutoff = new Date(`${run.periodEnd}T23:59:59.999+08:00`)
		return this.db.transaction(
			async tx => {
				const ledger = (await this.trialBalance.ledgerRows(run.companyId, cutoff, tx)).map(row => ({
					...row,
					accountCode: row.accountCode ?? "UNKNOWN",
					accountName: row.accountName ?? "Unmapped company COA account",
				}))
				const [
					sales,
					purchases,
					payments,
					returns,
					refunds,
					vouchers,
					books,
					adjustments,
					discounts,
				] = await Promise.all([
					tx
						.select({ invoice: salesInvoices, party: customers.name })
						.from(salesInvoices)
						.leftJoin(
							customers,
							and(
								eq(customers.id, salesInvoices.customerId),
								eq(customers.companyId, run.companyId)
							)
						)
						.where(eq(salesInvoices.companyId, run.companyId)),
					tx
						.select({ invoice: apSupplierInvoices, party: suppliers.name })
						.from(apSupplierInvoices)
						.leftJoin(
							suppliers,
							and(
								eq(suppliers.id, apSupplierInvoices.supplierId),
								eq(suppliers.companyId, run.companyId)
							)
						)
						.where(eq(apSupplierInvoices.companyId, run.companyId)),
					tx
						.select({ row: salesPayments })
						.from(salesPayments)
						.innerJoin(salesInvoices, eq(salesPayments.salesInvoiceId, salesInvoices.id))
						.where(eq(salesInvoices.companyId, run.companyId)),
					tx
						.select({ row: salesReturns })
						.from(salesReturns)
						.innerJoin(salesInvoices, eq(salesReturns.salesInvoiceId, salesInvoices.id))
						.where(eq(salesInvoices.companyId, run.companyId)),
					tx
						.select({ row: refundTransactions })
						.from(refundTransactions)
						.innerJoin(salesInvoices, eq(refundTransactions.salesInvoiceId, salesInvoices.id))
						.where(eq(salesInvoices.companyId, run.companyId)),
					tx
						.select({ row: apVouchers })
						.from(apVouchers)
						// Supplier advances on orders are assets, not reductions of the
						// invoice AP-control balance reconciled by this schedule.
						.innerJoin(apSupplierInvoices, eq(apVouchers.supplierInvoiceId, apSupplierInvoices.id))
						.where(
							and(
								eq(apVouchers.companyId, run.companyId),
								eq(apSupplierInvoices.companyId, run.companyId)
							)
						),
					tx
						.select({
							id: looseleafSourceDocuments.id,
							entryId: looseleafSourceDocuments.canonicalJournalEntryId,
						})
						.from(looseleafSourceDocuments)
						.where(
							and(
								eq(looseleafSourceDocuments.companyId, run.companyId),
								inArray(looseleafSourceDocuments.journalKind, ["sales_book", "purchases_book"])
							)
						),
					tx
						.select()
						.from(adjustmentDocuments)
						.where(eq(adjustmentDocuments.companyId, run.companyId)),
					tx
						.select({ row: salesDiscounts })
						.from(salesDiscounts)
						.innerJoin(salesInvoices, eq(salesDiscounts.salesInvoiceId, salesInvoices.id))
						.where(eq(salesInvoices.companyId, run.companyId)),
				])
				const entries = new Map(ledger.map(row => [row.entryId, row]))
				const bookByEntry = new Map(
					books.filter(row => row.entryId !== null).map(row => [row.entryId!, row.id])
				)
				const sources: SourceInvoice[] = []
				for (const { invoice, party } of sales) {
					sources.push({
						kind: "sales",
						id: invoice.id,
						entryId: invoice.canonicalJournalEntryId ?? 0,
						invoiceNo: invoice.invoiceNo ?? invoice.receiptNo ?? invoice.transactionNo,
						amount: invoice.netAmount,
						date: invoice.transactionDate,
						partyKey:
							invoice.customerId && party
								? `customer:${invoice.customerId}`
								: `sales-invoice:${invoice.id}`,
						partyName: invoice.sourceCustomerName ?? party ?? "Customer not recorded",
						bookSourceId: bookByEntry.get(invoice.canonicalJournalEntryId ?? 0) ?? null,
					})
				}
				for (const { invoice, party } of purchases) {
					sources.push({
						kind: "purchase",
						id: invoice.id,
						entryId: invoice.journalEntryId ?? 0,
						invoiceNo: invoice.invoiceNo,
						amount: invoice.totalAmount,
						date: invoice.invoiceDate,
						partyKey:
							invoice.supplierId && party
								? `supplier:${invoice.supplierId}`
								: `purchase-invoice:${invoice.id}`,
						partyName: party ?? "Vendor not recorded",
						bookSourceId: bookByEntry.get(invoice.journalEntryId ?? 0) ?? null,
					})
				}
				const movements: SourceMovement[] = []
				const add = (
					key: string,
					entryId: number | null,
					date: Date | null,
					amount: string,
					supported = true
				) => {
					if (entryId && entries.has(entryId))
						movements.push({
							invoiceKey: key,
							entryId,
							date: date ?? entries.get(entryId)!.entryDate,
							amount,
							supported,
						})
				}
				// Signed receipt rows already include payment-reversal rows; never count reversal pointers again.
				for (const { row } of payments)
					add(
						`sales:${row.salesInvoiceId}`,
						row.canonicalJournalEntryId,
						row.receivedAt,
						money(-cents(row.amount))
					)
				for (const { row } of returns)
					add(
						`sales:${row.salesInvoiceId}`,
						row.reversalJournalEntryId,
						row.returnedAt,
						money(-cents(row.returnAmount)),
						!row.reason.trim().toUpperCase().startsWith("[REJECTED]")
					)
				const linkedRefunds = new Set(
					returns
						.filter(
							({ row }) =>
								row.linkedRefundId &&
								row.reversalJournalEntryId &&
								entries.has(row.reversalJournalEntryId)
						)
						.map(({ row }) => row.linkedRefundId)
				)
				for (const { row } of refunds)
					add(
						`sales:${row.salesInvoiceId}`,
						row.reversalJournalEntryId,
						row.refundedAt,
						linkedRefunds.has(row.id) ? row.refundAmount : "0.00",
						!row.reason.trim().toUpperCase().startsWith("[REJECTED]")
					)
				for (const { row } of vouchers) {
					add(
						`purchase:${row.supplierInvoiceId}`,
						row.paymentJournalEntryId,
						row.paidAt,
						money(-cents(row.amount))
					)
					add(
						`purchase:${row.supplierInvoiceId}`,
						row.reversalJournalEntryId,
						null,
						row.amount,
						row.paymentJournalEntryId !== null
					)
				}
				for (const { invoice } of purchases)
					add(
						`purchase:${invoice.id}`,
						invoice.reversalJournalEntryId,
						null,
						money(-cents(invoice.totalAmount))
					)
				const salesById = new Map(sales.map(({ invoice }) => [invoice.id, invoice]))
				const discountsOnOriginalJournal = new Map<number, number>()
				for (const { row } of discounts) {
					const invoice = salesById.get(row.salesInvoiceId)
					if (
						row.canonicalJournalEntryId !== null &&
						row.canonicalJournalEntryId === invoice?.canonicalJournalEntryId
					) {
						discountsOnOriginalJournal.set(
							row.salesInvoiceId,
							(discountsOnOriginalJournal.get(row.salesInvoiceId) ?? 0) + 1
						)
					}
				}
				for (const { row } of discounts) {
					const invoice = salesById.get(row.salesInvoiceId)
					const entry =
						row.canonicalJournalEntryId === null
							? undefined
							: entries.get(row.canonicalJournalEntryId)
					// The original invoice contributes its net amount and the reconciliation
					// independently checks its full control-account posting against that net.
					if (
						invoice?.recordOrigin === "system_issued" &&
						entry?.entryStatus === "Posted" &&
						entry.entryId === invoice.canonicalJournalEntryId &&
						entry.sourceModule === "sales-invoice" &&
						entry.sourceDocumentType === "sales_invoice" &&
						entry.sourceRecordId === String(invoice.id) &&
						invoice.postedAt &&
						row.createdAt <= invoice.postedAt &&
						row.approvedById &&
						row.reversalOfId === null &&
						discountsOnOriginalJournal.get(invoice.id) === 1 &&
						cents(row.amount) > 0n &&
						cents(row.amount) === cents(invoice.discountAmount) &&
						cents(invoice.grossAmount) - cents(invoice.discountAmount) === cents(invoice.netAmount)
					)
						continue
					add(
						`sales:${row.salesInvoiceId}`,
						row.canonicalJournalEntryId,
						row.createdAt,
						"0.00",
						false
					)
				}
				const known = new Set(movements.map(row => row.entryId))
				for (const adjustment of adjustments) {
					if (adjustment.canonicalJournalEntryId && !known.has(adjustment.canonicalJournalEntryId))
						add(
							`sales:${adjustment.originalSalesInvoiceId}`,
							adjustment.canonicalJournalEntryId,
							adjustment.issuedAt,
							"0.00",
							false
						)
				}
				return reconcileSupportingSchedule(
					{
						...line,
						runId: run.id,
						lineId: line.id,
						periodStart: run.periodStart,
						periodEnd: run.periodEnd,
					},
					ledger,
					sources,
					movements
				)
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}
}
