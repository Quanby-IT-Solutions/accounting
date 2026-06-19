import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	generalLedgerPostings,
	journalEntries,
	journalEntryLines,
	salesInvoices,
	users,
	voidTransactions,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type VoidOutput = V1Outputs["voidTransactions"]["list"][number]
type VoidListInput = NonNullable<V1Inputs["voidTransactions"]["list"]>
type VoidRequestInput = V1Inputs["voidTransactions"]["request"]
type VoidUpdateInput = V1Inputs["voidTransactions"]["update"]
type VoidApproveInput = V1Inputs["voidTransactions"]["approve"]
type VoidRejectInput = V1Inputs["voidTransactions"]["reject"]
type VoidPostInput = V1Inputs["voidTransactions"]["post"]

type VoidRow = typeof voidTransactions.$inferSelect

type ApprovalStatus = VoidOutput["approvalStatus"]
const REJECTED_PREFIX = "[REJECTED]"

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

function voidNo(id: number) {
	return `VOID-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	if (!isRejectedReason(reason)) return reason
	return reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}

@Injectable()
export class VoidTransactionsService {
	private readonly db = createDBClient()

	async list(input: VoidListInput): Promise<VoidOutput[]> {
		const filters = [
			input.salesInvoiceId ? eq(voidTransactions.salesInvoiceId, input.salesInvoiceId) : undefined,
		].filter(Boolean)

		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(voidTransactions)
						.where(and(...filters))
						.orderBy(desc(voidTransactions.id))
				: await this.db.select().from(voidTransactions).orderBy(desc(voidTransactions.id))

		const hydrated = await this.hydrate(rows)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			const statusMatches = input.approvalStatus ? row.approvalStatus === input.approvalStatus : true
			const terminalMatches = input.terminalId ? row.terminalId === input.terminalId : true
			const branchMatches = input.branchId ? row.branchId === input.branchId : true
			if (!statusMatches || !terminalMatches || !branchMatches) return false
			if (!search) return true

			return [
				row.voidNo,
				row.originalReceiptNo,
				row.originalSaleReference,
				row.voidReason,
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number): Promise<VoidOutput> {
		const row = await this.getVoidRow(id)
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Void transaction #${id} not found.`)
		return result
	}

	async request(input: VoidRequestInput): Promise<VoidOutput> {
		if (!input.voidReason.trim()) throw new BadRequestException("Void reason is required.")
		const invoice = await this.getInvoice(input.salesInvoiceId)
		this.assertInvoiceCanBeVoided(invoice)
		await this.assertNoExistingVoid(invoice.id)

		const [created] = await this.db
			.insert(voidTransactions)
			.values({
				salesInvoiceId: invoice.id,
				voidNo: `VOID-REQ-${Date.now()}`,
				reason: input.voidReason.trim(),
				requestedById: input.requestedById?.trim() || null,
				approvedById: null,
				voidedAt: new Date(0),
				createdAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create void request.")

		await this.db.update(voidTransactions).set({ voidNo: voidNo(created.id) }).where(eq(voidTransactions.id, created.id))

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.requestedById?.trim() || null,
			action: "create",
			entityId: String(created.id),
			activity: `Requested void ${voidNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
			note: input.notes,
		})

		return this.get(created.id)
	}

	async update(input: VoidUpdateInput): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		if (existing.originalJournalEntryId !== null || existing.voidedAt.getTime() > 0 || isRejectedReason(existing.reason)) {
			throw new BadRequestException("Only pending void requests can be edited.")
		}

		const [updated] = await this.db
			.update(voidTransactions)
			.set({
				reason: input.voidReason?.trim() || existing.reason,
			})
			.where(eq(voidTransactions.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Void transaction #${input.id} not found.`)
		return this.get(updated.id)
	}

	async approve(input: VoidApproveInput): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		if (existing.voidedAt.getTime() > 0) throw new BadRequestException("Void request is already posted.")
		if (existing.originalJournalEntryId !== null) throw new BadRequestException("Void request is already approved.")
		if (isRejectedReason(existing.reason)) throw new BadRequestException("Rejected void request cannot be approved.")
		const approverId = input.approvedById?.trim() || (await this.getDefaultUserId())

		await this.db
			.update(voidTransactions)
			.set({
				approvedById: approverId,
				originalJournalEntryId: existing.originalJournalEntryId ?? -existing.id,
			})
			.where(eq(voidTransactions.id, input.id))

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.approvedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Approved void ${existing.voidNo}`,
			note: input.notes,
		})

		return this.get(input.id)
	}

	async reject(input: VoidRejectInput): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		if (existing.voidedAt.getTime() > 0) throw new BadRequestException("Posted void cannot be rejected.")
		if (existing.approvedById) throw new BadRequestException("Approved void request cannot be rejected.")

		const rejectionReason = input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"

		await this.db
			.update(voidTransactions)
			.set({ approvedById: null, originalJournalEntryId: null, reason: `${REJECTED_PREFIX} ${rejectionReason}` })
			.where(eq(voidTransactions.id, input.id))

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.rejectedById?.trim() || null,
			action: "update",
			entityId: String(input.id),
			activity: `Rejected void ${existing.voidNo}`,
			note: input.reason,
		})

		return this.get(input.id)
	}

	async post(input: VoidPostInput): Promise<VoidOutput> {
		const existing = await this.getVoidRow(input.id)
		if (existing.originalJournalEntryId === null) {
			throw new BadRequestException("Approval is required before posting void reversal.")
		}
		if (existing.voidedAt.getTime() > 0) throw new BadRequestException("Void transaction already posted.")
		if (isRejectedReason(existing.reason)) {
			throw new BadRequestException("Rejected void requests cannot be posted.")
		}

		const invoice = await this.getInvoice(existing.salesInvoiceId)
		this.assertInvoiceCanBeVoided(invoice)

		const reversalEntryId = await this.db.transaction(async tx => {
			const entryId = await this.createVoidReversalEntry(tx, invoice, existing)

			await tx
				.update(voidTransactions)
				.set({
					reversalJournalEntryId: entryId,
					voidedAt: new Date(),
				})
				.where(eq(voidTransactions.id, input.id))

			await tx
				.update(salesInvoices)
				.set({
					status: "voided",
					updatedAt: new Date(),
				})
				.where(eq(salesInvoices.id, invoice.id))

			return entryId
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "void",
			entityId: String(input.id),
			activity: `Posted void ${existing.voidNo} and marked ${invoiceDocumentNo(invoice)} as voided`,
			note: input.notes,
		})

		await this.writeAudit({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			userId: input.postedById?.trim() || null,
			action: "export",
			entityId: String(input.id),
			activity: `Included void ${existing.voidNo} in BIR/reporting review`,
		})

		if (!reversalEntryId) throw new BadRequestException("Failed to post void reversal entry.")
		return this.get(input.id)
	}

	private async hydrate(rows: VoidRow[]): Promise<VoidOutput[]> {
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

		const reversalEntryIds = rows
			.map(row => row.reversalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const reversalEntries = reversalEntryIds.length
			? await this.db
					.select({ id: journalEntries.id, entryNo: journalEntries.entryNo })
					.from(journalEntries)
					.where(inArray(journalEntries.id, reversalEntryIds))
			: []
		const reversalMap = new Map(reversalEntries.map(entry => [entry.id, entry.entryNo]))

		return rows.map(row => {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice) throw new NotFoundException(`Invoice ${row.salesInvoiceId} not found for void ${row.id}.`)

			let approvalStatus: ApprovalStatus = "pending"
			if (row.voidedAt.getTime() > 0) approvalStatus = "posted"
			else if (row.originalJournalEntryId !== null) approvalStatus = "approved"
			else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

			return {
				id: row.id,
				voidNo: row.voidNo,
				salesInvoiceId: row.salesInvoiceId,
				originalReceiptNo: invoiceDocumentNo(invoice),
				originalSaleReference: invoice.transactionNo,
				terminalId: invoice.terminalId,
				branchId: invoice.branchId,
				voidReason: stripRejectedPrefix(row.reason),
				requestedById: row.requestedById,
				approvedById: row.approvedById,
				approvalStatus,
				reversalJournalEntryId: row.reversalJournalEntryId,
				reversalJournalRef: row.reversalJournalEntryId ? reversalMap.get(row.reversalJournalEntryId) ?? null : null,
				originalNetAmount: toMoney(invoice.netAmount),
				notes: approvalStatus === "rejected" ? stripRejectedPrefix(row.reason) : null,
				createdAt: toTimestamp(row.createdAt),
				voidedAt: toTimestamp(row.voidedAt),
			}
		})
	}

	private async createVoidReversalEntry(tx: any, invoice: typeof salesInvoices.$inferSelect, voidRow: VoidRow) {
		const entryNo = await this.generateJournalEntryNo(tx, invoice.companyId)
		const [entry] = await tx
			.insert(journalEntries)
			.values({
				companyId: invoice.companyId,
				entryNo,
				entryDate: new Date(),
				sourceModule: "void-transactions",
				sourceDocumentType: "void_transaction",
				sourceDocumentId: String(voidRow.id),
				description: `Void reversal for ${invoiceDocumentNo(invoice)}`,
				status: "posted",
				postedAt: new Date(),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning({ id: journalEntries.id })
		if (!entry) return null

		const netAmount = Math.abs(toNumber(invoice.netAmount))
		const outputVat = Math.abs(toNumber(invoice.outputVatAmount))
		const salesAmount = Math.max(netAmount - outputVat, 0)
		const inventoryAmount = Number((salesAmount * 0.6).toFixed(2))
		const cogsAmount = inventoryAmount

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

		const salesRevenueAccountId = byType.get("income") ?? fallbackAccount
		const outputVatAccountId = byType.get("liability") ?? fallbackAccount
		const cashOrArAccountId = byType.get("asset") ?? fallbackAccount
		const inventoryAccountId = byType.get("asset") ?? fallbackAccount
		const cogsAccountId = byType.get("expense") ?? fallbackAccount

		const lineDrafts = [
			{ accountId: salesRevenueAccountId, debit: salesAmount, credit: 0, memo: "Reverse sales revenue" },
			{ accountId: outputVatAccountId, debit: outputVat, credit: 0, memo: "Reverse output VAT" },
			{ accountId: cashOrArAccountId, debit: 0, credit: netAmount, memo: "Reverse cash/AR" },
			{ accountId: inventoryAccountId, debit: inventoryAmount, credit: 0, memo: "Restore inventory" },
			{ accountId: cogsAccountId, debit: 0, credit: cogsAmount, memo: "Reverse COGS" },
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
			throw new BadRequestException("Reversal journal balances are invalid.")
		}

		return entry.id
	}

	private assertInvoiceCanBeVoided(invoice: typeof salesInvoices.$inferSelect) {
		if (!invoice) throw new NotFoundException("Original transaction is required.")
		if (invoice.status !== "posted" && invoice.status !== "paid" && invoice.status !== "partially_paid") {
			throw new BadRequestException("Only posted transactions can be voided.")
		}
	}

	private async assertNoExistingVoid(salesInvoiceId: number) {
		const existing = await this.db
			.select({ id: voidTransactions.id, voidedAt: voidTransactions.voidedAt })
			.from(voidTransactions)
			.where(eq(voidTransactions.salesInvoiceId, salesInvoiceId))
			.limit(1)
		if (existing[0]) {
			await this.writeAudit({
				companyId: null,
				branchId: null,
				userId: null,
				action: "update",
				entityId: String(existing[0].id),
				activity: `Failed duplicate void attempt on sales invoice #${salesInvoiceId}`,
			})
			throw new BadRequestException("Duplicate voids for the same transaction are not allowed.")
		}
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		userId: string | null
		action: "create" | "update" | "void" | "export"
		entityId: string
		activity: string
		note?: string
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "void-transactions",
			entityName: "void_transaction",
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

	private async getVoidRow(id: number) {
		const [row] = await this.db.select().from(voidTransactions).where(eq(voidTransactions.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Void transaction #${id} not found.`)
		return row
	}

	private async getDefaultUserId() {
		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}
}
