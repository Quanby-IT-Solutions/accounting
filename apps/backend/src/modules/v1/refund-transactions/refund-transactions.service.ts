import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	customers,
	generalLedgerPostings,
	journalEntries,
	journalEntryLines,
	refundTransactions,
	salesInvoices,
	salesReturns,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type RefundOutput = V1Outputs["refundTransactions"]["list"][number]
type RefundListInput = NonNullable<V1Inputs["refundTransactions"]["list"]>
type RefundRequestInput = V1Inputs["refundTransactions"]["request"]
type RefundUpdateInput = V1Inputs["refundTransactions"]["update"]
type RefundApproveInput = V1Inputs["refundTransactions"]["approve"]
type RefundRejectInput = V1Inputs["refundTransactions"]["reject"]
type RefundPostInput = V1Inputs["refundTransactions"]["post"]

type RefundRow = typeof refundTransactions.$inferSelect
type ApprovalStatus = RefundOutput["approvalStatus"]

const REJECTED_PREFIX = "[REJECTED]"
const DEFAULT_APPROVAL_THRESHOLD = 5000

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function refundNo(id: number) {
	return `RF-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	if (!isRejectedReason(reason)) return reason
	return reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}

@Injectable()
export class RefundTransactionsService {
	private readonly db = createDBClient()
	private readonly approvalThreshold = Number(process.env.REFUND_APPROVAL_THRESHOLD ?? DEFAULT_APPROVAL_THRESHOLD)

	async list(input: RefundListInput): Promise<RefundOutput[]> {
		const filters = [
			input.salesInvoiceId ? eq(refundTransactions.salesInvoiceId, input.salesInvoiceId) : undefined,
			input.refundMethod ? eq(refundTransactions.refundMethod, input.refundMethod) : undefined,
		].filter(Boolean)

		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(refundTransactions)
						.where(and(...filters))
						.orderBy(desc(refundTransactions.id))
				: await this.db.select().from(refundTransactions).orderBy(desc(refundTransactions.id))

		const hydrated = await this.hydrate(rows)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			const approvalMatches = input.approvalStatus ? row.approvalStatus === input.approvalStatus : true
			const postingMatches = input.postingStatus ? row.postingStatus === input.postingStatus : true
			const terminalMatches = input.terminalId ? row.terminalId === input.terminalId : true
			const branchMatches = input.branchId ? row.branchId === input.branchId : true
			if (!approvalMatches || !postingMatches || !terminalMatches || !branchMatches) return false
			if (!search) return true

			return [
				row.refundNo,
				row.originalReceiptNo,
				row.originalSaleReference,
				row.customerName ?? "",
				row.refundReason,
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number): Promise<RefundOutput> {
		const row = await this.getRefundRow(id)
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Refund transaction #${id} not found.`)
		return result
	}

	async request(input: RefundRequestInput): Promise<RefundOutput> {
		if (!input.refundReason.trim()) throw new BadRequestException("Refund reason is required.")
		if (toNumber(input.refundAmount) <= 0) throw new BadRequestException("Refund amount must be positive.")

		const invoice = await this.getInvoice(input.salesInvoiceId)
		this.assertInvoiceCanBeRefunded(invoice)

		const refundableBalance = await this.getRefundableBalance(invoice.id)
		if (toNumber(input.refundAmount) > refundableBalance + 0.009) {
			throw new BadRequestException("Refund amount exceeds refundable balance.")
		}

		const requestedById = input.requestedById?.trim() || null
		const shouldAutoApprove = toNumber(input.refundAmount) < this.approvalThreshold
		const approvedById = shouldAutoApprove ? requestedById || (await this.getDefaultUserId()) : null
		const outputVat =
			input.outputVatAmount ??
			this.computeProportionalVat({
				invoiceNet: toNumber(invoice.netAmount),
				invoiceVat: toNumber(invoice.outputVatAmount),
				refundAmount: toNumber(input.refundAmount),
			})

		const [created] = await this.db
			.insert(refundTransactions)
			.values({
				salesInvoiceId: invoice.id,
				refundNo: `RF-REQ-${Date.now()}`,
				refundMethod: input.refundMethod,
				reason: input.refundReason.trim(),
				refundAmount: toMoney(input.refundAmount),
				outputVatAmount: toMoney(outputVat),
				processedById: requestedById,
				approvedById,
				refundedAt: new Date(0),
				createdAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create refund request.")

		await this.db
			.update(refundTransactions)
			.set({ refundNo: refundNo(created.id) })
			.where(eq(refundTransactions.id, created.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: requestedById,
			action: "create",
			entityId: String(created.id),
			activity: `Requested refund ${refundNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		return this.get(created.id)
	}

	async update(input: RefundUpdateInput): Promise<RefundOutput> {
		const existing = await this.getRefundRow(input.id)
		if (existing.refundedAt.getTime() > 0 || isRejectedReason(existing.reason) || existing.approvedById !== null) {
			throw new BadRequestException("Only pending refund requests can be edited.")
		}

		const nextAmount = input.refundAmount ? toNumber(input.refundAmount) : toNumber(existing.refundAmount)
		if (nextAmount <= 0) throw new BadRequestException("Refund amount must be positive.")

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		const refundableBalance = await this.getRefundableBalance(invoice.id, input.id)
		if (nextAmount > refundableBalance + 0.009) {
			throw new BadRequestException("Refund amount exceeds refundable balance.")
		}

		const [updated] = await this.db
			.update(refundTransactions)
			.set({
				reason: input.refundReason?.trim() || existing.reason,
				refundMethod: input.refundMethod ?? existing.refundMethod,
				refundAmount: input.refundAmount ? toMoney(input.refundAmount) : existing.refundAmount,
				outputVatAmount:
					input.outputVatAmount !== undefined
						? toMoney(input.outputVatAmount)
						: existing.outputVatAmount,
			})
			.where(eq(refundTransactions.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Refund transaction #${input.id} not found.`)
		return this.get(updated.id)
	}

	async approve(input: RefundApproveInput): Promise<RefundOutput> {
		const existing = await this.getRefundRow(input.id)
		if (existing.refundedAt.getTime() > 0) throw new BadRequestException("Refund is already posted.")
		if (existing.approvedById !== null) throw new BadRequestException("Refund request is already approved.")
		if (isRejectedReason(existing.reason)) throw new BadRequestException("Rejected refund request cannot be approved.")

		const approverId = input.approvedById?.trim() || (await this.getDefaultUserId())

		await this.db
			.update(refundTransactions)
			.set({ approvedById: approverId })
			.where(eq(refundTransactions.id, input.id))

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: approverId,
			action: "update",
			entityId: String(input.id),
			activity: `Approved refund ${existing.refundNo}`,
			note: input.notes,
		})

		return this.get(input.id)
	}

	async reject(input: RefundRejectInput): Promise<RefundOutput> {
		const existing = await this.getRefundRow(input.id)
		if (existing.refundedAt.getTime() > 0) throw new BadRequestException("Posted refund cannot be rejected.")

		const rejectionReason = input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"

		await this.db
			.update(refundTransactions)
			.set({
				approvedById: null,
				reason: `${REJECTED_PREFIX} ${rejectionReason}`,
			})
			.where(eq(refundTransactions.id, input.id))

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.rejectedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Rejected refund ${existing.refundNo}`,
			note: input.reason,
		})

		return this.get(input.id)
	}

	async post(input: RefundPostInput): Promise<RefundOutput> {
		const existing = await this.getRefundRow(input.id)
		if (existing.refundedAt.getTime() > 0) {
			throw new BadRequestException("Refund transaction already posted.")
		}
		if (isRejectedReason(existing.reason)) {
			throw new BadRequestException("Rejected refund requests cannot be posted.")
		}
		if (toNumber(existing.refundAmount) >= this.approvalThreshold && existing.approvedById === null) {
			throw new BadRequestException("Approval is required for this refund amount threshold.")
		}

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		this.assertInvoiceCanBeRefunded(invoice)

		const refundableBalance = await this.getRefundableBalance(invoice.id, input.id, true)
		if (toNumber(existing.refundAmount) > refundableBalance + 0.009) {
			throw new BadRequestException("Refund amount exceeds remaining refundable balance.")
		}

		const reversalEntryId = await this.db.transaction(async tx => {
			const entryId = await this.createRefundReversalEntry(tx, invoice, existing)
			const refundAmount = toNumber(existing.refundAmount)
			const newAmountPaid = Math.max(toNumber(invoice.amountPaid) - refundAmount, 0)
			const newBalanceDue = Math.max(toNumber(invoice.netAmount) - newAmountPaid, 0)
			const postedRefundTotal = await this.getPostedRefundTotal(invoice.id)
			const totalAfterPost = postedRefundTotal + refundAmount
			const newStatus =
				totalAfterPost + 0.009 >= toNumber(invoice.netAmount)
					? "refunded"
					: newAmountPaid + 0.009 >= toNumber(invoice.netAmount)
						? "paid"
						: "partially_paid"

			await tx
				.update(refundTransactions)
				.set({
					refundedAt: new Date(),
				})
				.where(eq(refundTransactions.id, input.id))

			await tx
				.update(salesInvoices)
				.set({
					amountPaid: toMoney(newAmountPaid),
					balanceDue: toMoney(newBalanceDue),
					status: newStatus,
					updatedAt: new Date(),
				})
				.where(eq(salesInvoices.id, invoice.id))

			return entryId
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "refund",
			entityId: String(input.id),
			activity: `Posted refund ${existing.refundNo} and updated ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "export",
			entityId: String(input.id),
			activity: `Included refund ${existing.refundNo} in BIR/sales reports`,
		})

		if (!reversalEntryId) throw new BadRequestException("Failed to post refund reversal entry.")
		return this.get(input.id)
	}

	private async hydrate(rows: RefundRow[]): Promise<RefundOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				receiptNo: salesInvoices.receiptNo,
				invoiceNo: salesInvoices.invoiceNo,
				transactionNo: salesInvoices.transactionNo,
				terminalId: salesInvoices.terminalId,
				branchId: salesInvoices.branchId,
				customerId: salesInvoices.customerId,
				netAmount: salesInvoices.netAmount,
			})
			.from(salesInvoices)
			.where(inArray(salesInvoices.id, invoiceIds))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

		const customerIds = Array.from(new Set(invoices.map(invoice => invoice.customerId).filter((id): id is number => typeof id === "number")))
		const customerRows = customerIds.length
			? await this.db
					.select({ id: customers.id, name: customers.name })
					.from(customers)
					.where(inArray(customers.id, customerIds))
			: []
		const customerMap = new Map(customerRows.map(customer => [customer.id, customer.name]))

		const postedRows = await this.db
			.select({ salesInvoiceId: refundTransactions.salesInvoiceId, refundAmount: refundTransactions.refundAmount })
			.from(refundTransactions)
			.where(and(inArray(refundTransactions.salesInvoiceId, invoiceIds), isNotNull(refundTransactions.refundedAt)))
		const postedTotalMap = new Map<number, number>()
		for (const row of postedRows) {
			postedTotalMap.set(row.salesInvoiceId, (postedTotalMap.get(row.salesInvoiceId) ?? 0) + toNumber(row.refundAmount))
		}

		const returnRows = await this.db
			.select({ salesInvoiceId: salesReturns.salesInvoiceId, returnNo: salesReturns.returnNo })
			.from(salesReturns)
			.where(inArray(salesReturns.salesInvoiceId, invoiceIds))
		const returnMap = new Map<number, string>()
		for (const row of returnRows) {
			if (!returnMap.has(row.salesInvoiceId)) returnMap.set(row.salesInvoiceId, row.returnNo)
		}

		return rows.map(row => {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice) throw new NotFoundException(`Invoice ${row.salesInvoiceId} not found for refund ${row.id}.`)

			let approvalStatus: ApprovalStatus = "pending"
			if (row.refundedAt.getTime() > 0) approvalStatus = "posted"
			else if (row.approvedById !== null) approvalStatus = "approved"
			else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

			const postedTotal = postedTotalMap.get(row.salesInvoiceId) ?? 0
			const refundableBalance = Math.max(toNumber(invoice.netAmount) - postedTotal, 0)

			return {
				id: row.id,
				refundNo: row.refundNo,
				salesInvoiceId: row.salesInvoiceId,
				originalReceiptNo: invoiceDocumentNo(invoice),
				originalSaleReference: invoice.transactionNo,
				customerName: invoice.customerId ? customerMap.get(invoice.customerId) ?? null : null,
				terminalId: invoice.terminalId,
				branchId: invoice.branchId,
				refundReason: stripRejectedPrefix(row.reason),
				refundMethod: row.refundMethod,
				refundAmount: toMoney(row.refundAmount),
				outputVatAmount: toMoney(row.outputVatAmount),
				tenderReversalAmount: toMoney(row.refundAmount),
				linkedReturnRef: returnMap.get(row.salesInvoiceId) ?? null,
				requestedById: row.processedById,
				approvedById: row.approvedById,
				approvalStatus,
				postingStatus: approvalStatus === "posted" ? "posted" : "unposted",
				reversalJournalEntryId: null,
				reversalJournalRef: null,
				originalNetAmount: toMoney(invoice.netAmount),
				refundableBalance: toMoney(refundableBalance),
				notes: approvalStatus === "rejected" ? stripRejectedPrefix(row.reason) : null,
				createdAt: toTimestamp(row.createdAt),
				refundedAt: toTimestamp(row.refundedAt),
			}
		})
	}

	private async createRefundReversalEntry(tx: any, invoice: typeof salesInvoices.$inferSelect, refundRow: RefundRow) {
		const entryNo = await this.generateJournalEntryNo(tx, invoice.companyId)
		const [entry] = await tx
			.insert(journalEntries)
			.values({
				companyId: invoice.companyId,
				entryNo,
				entryDate: new Date(),
				sourceModule: "refund-transactions",
				sourceDocumentType: "refund_transaction",
				sourceDocumentId: String(refundRow.id),
				description: `Refund reversal for ${invoiceDocumentNo(invoice)}`,
				status: "posted",
				postedAt: new Date(),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning({ id: journalEntries.id })
		if (!entry) return null

		const refundAmount = Math.abs(toNumber(refundRow.refundAmount))
		const outputVat = Math.abs(toNumber(refundRow.outputVatAmount))
		const salesReturn = Math.max(refundAmount - outputVat, 0)

		const accounts = await tx
			.select({ id: chartOfAccounts.id, accountType: chartOfAccounts.accountType })
			.from(chartOfAccounts)
			.where(and(eq(chartOfAccounts.companyId, invoice.companyId), eq(chartOfAccounts.isActive, true)))
			.orderBy(chartOfAccounts.id)

		const byType = new Map<string, number>()
		for (const account of accounts as Array<{ id: number; accountType: string }>) {
			if (!byType.has(account.accountType)) byType.set(account.accountType, account.id)
		}
		const fallbackAccount = accounts[0]?.id
		if (!fallbackAccount) return entry.id

		const salesReturnsAccountId = byType.get("contra_income") ?? byType.get("expense") ?? fallbackAccount
		const outputVatAccountId = byType.get("liability") ?? fallbackAccount
		const tenderAccountId = byType.get("asset") ?? fallbackAccount

		const lineDrafts = [
			{ accountId: salesReturnsAccountId, debit: salesReturn, credit: 0, memo: "Sales return reversal" },
			{ accountId: outputVatAccountId, debit: outputVat, credit: 0, memo: "Output VAT reversal" },
			{ accountId: tenderAccountId, debit: 0, credit: refundAmount, memo: "Tender reversal" },
		].filter(line => Math.abs(line.debit) > 0.0001 || Math.abs(line.credit) > 0.0001)

		const insertedLines = [] as Array<{ id: number; accountId: number; debit: number; credit: number }>
		for (const [index, draft] of lineDrafts.entries()) {
			const [inserted] = await tx
				.insert(journalEntryLines)
				.values({
					journalEntryId: entry.id,
					lineNo: index + 1,
					accountId: draft.accountId,
					debit: toMoney(draft.debit),
					credit: toMoney(draft.credit),
					memo: draft.memo,
					createdAt: new Date(),
				})
				.returning({ id: journalEntryLines.id })
			if (!inserted) continue
			insertedLines.push({ id: inserted.id, accountId: draft.accountId, debit: draft.debit, credit: draft.credit })
		}

		for (const line of insertedLines) {
			await tx.insert(generalLedgerPostings).values({
				companyId: invoice.companyId,
				journalEntryLineId: line.id,
				accountId: line.accountId,
				postingDate: new Date(),
				debit: toMoney(line.debit),
				credit: toMoney(line.credit),
				runningBalance: toMoney(line.debit - line.credit),
				createdAt: new Date(),
			})
		}

		const totalDebit = insertedLines.reduce((sum, line) => sum + line.debit, 0)
		const totalCredit = insertedLines.reduce((sum, line) => sum + line.credit, 0)
		if (Math.abs(totalDebit - totalCredit) > 0.01) {
			throw new BadRequestException("Refund journal balances are invalid.")
		}

		return entry.id
	}

	private assertInvoiceCanBeRefunded(invoice: typeof salesInvoices.$inferSelect) {
		if (!invoice) throw new NotFoundException("Original transaction is required.")
		if (invoice.status === "voided") {
			throw new BadRequestException("Voided transactions are not eligible for refund.")
		}
		if (!["posted", "paid", "partially_paid", "refunded"].includes(invoice.status)) {
			throw new BadRequestException("Source transaction is not eligible for refund.")
		}
	}

	private async getRefundableBalance(salesInvoiceId: number, excludeRefundId?: number, postedOnly = false) {
		const invoice = await this.getInvoice(salesInvoiceId)
		const rows = await this.db
			.select({
				id: refundTransactions.id,
				refundAmount: refundTransactions.refundAmount,
				reason: refundTransactions.reason,
				refundedAt: refundTransactions.refundedAt,
			})
			.from(refundTransactions)
			.where(eq(refundTransactions.salesInvoiceId, salesInvoiceId))

		const consumed = rows.reduce((sum, row) => {
			if (excludeRefundId && row.id === excludeRefundId) return sum
			if (isRejectedReason(row.reason)) return sum
			if (postedOnly && row.refundedAt.getTime() <= 0) return sum
			return sum + toNumber(row.refundAmount)
		}, 0)

		return Math.max(toNumber(invoice.netAmount) - consumed, 0)
	}

	private async getPostedRefundTotal(salesInvoiceId: number) {
		const rows = await this.db
			.select({ refundAmount: refundTransactions.refundAmount })
			.from(refundTransactions)
			.where(and(eq(refundTransactions.salesInvoiceId, salesInvoiceId), isNotNull(refundTransactions.refundedAt)))

		return rows.reduce((sum, row) => sum + toNumber(row.refundAmount), 0)
	}

	private computeProportionalVat(input: { invoiceNet: number; invoiceVat: number; refundAmount: number }) {
		if (input.invoiceNet <= 0 || input.invoiceVat <= 0 || input.refundAmount <= 0) return 0
		return round2((input.refundAmount / input.invoiceNet) * input.invoiceVat)
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		userId: string | null
		action: "create" | "update" | "refund" | "export"
		entityId: string
		activity: string
		note?: string
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "refund-transactions",
			entityName: "refund_transaction",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}

	private async generateJournalEntryNo(tx: any, companyId: string) {
		const year = new Date().getFullYear()
		const prefix = `JE-${year}-`
		const rows = await tx
			.select({ entryNo: journalEntries.entryNo })
			.from(journalEntries)
			.where(eq(journalEntries.companyId, companyId))

		const max = rows.reduce((currentMax: number, row: { entryNo: string }) => {
			if (!row.entryNo.startsWith(prefix)) return currentMax
			const value = Number(row.entryNo.slice(prefix.length))
			return Number.isFinite(value) && value > currentMax ? value : currentMax
		}, 0)
		return `${prefix}${String(max + 1).padStart(6, "0")}`
	}

	private async getInvoice(id: number) {
		const [invoice] = await this.db.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	private async getRefundRow(id: number) {
		const [row] = await this.db.select().from(refundTransactions).where(eq(refundTransactions.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Refund transaction #${id} not found.`)
		return row
	}

	private async getDefaultUserId() {
		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}
}
