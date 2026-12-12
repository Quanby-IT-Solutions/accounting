import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	apVouchers,
	auditLogs,
	expenditureReportLineItems,
	expenditureReportRecords,
	financeChartAccounts,
	fundReleaseLineItems,
	fundReleaseRecords,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	salesPayments,
	treasuryBankAccounts,
	treasuryBankTransactions,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { businessDateKey } from "@/modules/v1/sales-controls/business-day"

type TreasuryBankAccountOutput = V1Outputs["treasuryBankAccounts"]["list"][number]
type TreasuryBankTransactionOutput = V1Outputs["treasuryBankTransactions"]["list"][number]
type TreasuryCashPositionOutput = V1Outputs["treasuryCashPosition"]["get"]
type TreasuryReleaseUtilizationOutput = V1Outputs["treasuryReleaseUtilization"]["list"][number]
type TreasuryBankStatementImportOutput = V1Outputs["treasuryBankTransactions"]["importStatement"]

type TreasuryBankAccountListInput = NonNullable<V1Inputs["treasuryBankAccounts"]["list"]>
type TreasuryBankAccountCreateInput = V1Inputs["treasuryBankAccounts"]["create"]
type TreasuryBankAccountUpdateInput = V1Inputs["treasuryBankAccounts"]["update"]
type TreasuryBankTransactionListInput = NonNullable<V1Inputs["treasuryBankTransactions"]["list"]>
type TreasuryBankTransactionCreateInput = V1Inputs["treasuryBankTransactions"]["create"]
type TreasuryBankStatementImportInput = V1Inputs["treasuryBankTransactions"]["importStatement"]
type TreasuryTransferInput = V1Inputs["treasuryBankTransactions"]["createTransfer"]
type TreasuryTransferOutput = V1Outputs["treasuryBankTransactions"]["createTransfer"]
type TreasuryReverseInput = V1Inputs["treasuryBankTransactions"]["reverse"]
type TreasuryDeleteInput = V1Inputs["treasuryBankTransactions"]["delete"]
type TreasuryDeleteOutput = V1Outputs["treasuryBankTransactions"]["delete"]
type TreasuryTx = Parameters<Parameters<ReturnType<typeof createDBClient>["transaction"]>[0]>[0]
type TreasuryCashPositionInput = NonNullable<V1Inputs["treasuryCashPosition"]["get"]>
type TreasuryReleaseUtilizationInput = NonNullable<V1Inputs["treasuryReleaseUtilization"]["list"]>

type TreasuryBankAccountRow = typeof treasuryBankAccounts.$inferSelect
type TreasuryBankTransactionRow = typeof treasuryBankTransactions.$inferSelect
type FundReleaseRow = typeof fundReleaseRecords.$inferSelect

type ParsedStatementRow = {
	transactionDate: string
	description: string
	debitAmount: string
	creditAmount: string
	referenceNo: string | null
}

const PENDING_RELEASE_STATUSES = new Set(["Draft", "For Review", "Approved"])
const UTILIZED_EXPENDITURE_STATUSES = new Set(["Approved", "Released", "Audited"])
const CASH_ACCOUNT_KEYWORDS = ["cash", "bank"]

function toDateInput(value?: string | null) {
	if (!value || value.trim().length === 0) return null
	return new Date(value)
}

function toDateOnly(value: Date | null | undefined) {
	return value ? value.toISOString().slice(0, 10) : null
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toNumericString(value: string | number | null | undefined) {
	return typeof value === "string" ? value : String(value ?? "0")
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function normalizeReference(referenceNo?: string | null) {
	return referenceNo?.trim().replace(/\s+/g, " ").toUpperCase() || ""
}

function normalizeDescription(description: string) {
	return description.trim().replace(/\s+/g, " ").toLowerCase()
}

function roundMoney(value: number) {
	return value.toFixed(2)
}

function getLatestDate(current: Date | null | undefined, candidate: Date | null | undefined) {
	if (!current) return candidate ?? null
	if (!candidate) return current
	return current.getTime() >= candidate.getTime() ? current : candidate
}

function buildDuplicateKey(params: {
	transactionDate: string
	description: string
	debitAmount: string | number
	creditAmount: string | number
	referenceNo?: string | null
}) {
	return [
		params.transactionDate,
		normalizeDescription(params.description),
		roundMoney(toNumber(params.debitAmount)),
		roundMoney(toNumber(params.creditAmount)),
		normalizeReference(params.referenceNo),
	].join("::")
}

function normalizeDateString(value: string) {
	const trimmed = value.trim()
	if (!trimmed) return null

	const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
	if (isoMatch) {
		const year = isoMatch[1]
		const month = isoMatch[2]
		const day = isoMatch[3]
		if (year && month && day) {
			return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
		}
	}

	const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
	if (slashMatch) {
		const month = slashMatch[1]
		const day = slashMatch[2]
		const year = slashMatch[3]
		if (year && month && day) {
			return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
		}
	}

	const parsed = new Date(trimmed)
	if (Number.isNaN(parsed.getTime())) return null
	return parsed.toISOString().slice(0, 10)
}

function parseAmount(value: string) {
	const trimmed = value.trim()
	if (!trimmed) return 0
	const normalized = trimmed.replace(/[₱,\s]/g, "").replace(/^\((.*)\)$/, "-$1")
	const parsed = Number(normalized)
	return Number.isFinite(parsed) ? parsed : Number.NaN
}

function parseCsvRows(csvContent: string) {
	const rows: string[][] = []
	let currentCell = ""
	let currentRow: string[] = []
	let inQuotes = false

	for (let index = 0; index < csvContent.length; index += 1) {
		const character = csvContent[index]
		const nextCharacter = csvContent[index + 1]

		if (character === '"') {
			if (inQuotes && nextCharacter === '"') {
				currentCell += '"'
				index += 1
			} else {
				inQuotes = !inQuotes
			}
			continue
		}

		if (character === "," && !inQuotes) {
			currentRow.push(currentCell.trim())
			currentCell = ""
			continue
		}

		if ((character === "\n" || character === "\r") && !inQuotes) {
			if (character === "\r" && nextCharacter === "\n") {
				index += 1
			}
			currentRow.push(currentCell.trim())
			if (currentRow.some(cell => cell.length > 0)) {
				rows.push(currentRow)
			}
			currentRow = []
			currentCell = ""
			continue
		}

		currentCell += character
	}

	currentRow.push(currentCell.trim())
	if (currentRow.some(cell => cell.length > 0)) {
		rows.push(currentRow)
	}

	return rows
}

function resolveColumnIndex(headers: string[], aliases: string[]) {
	const normalizedHeaders = headers.map(header =>
		header
			.trim()
			.toLowerCase()
			.replace(/[\s_-]+/g, " ")
	)
	return normalizedHeaders.findIndex(header => aliases.includes(header))
}

@Injectable()
export class TreasuryService {
	private readonly db = createDBClient()

	async listBankAccounts(
		input: TreasuryBankAccountListInput
	): Promise<TreasuryBankAccountOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			input.status ? eq(treasuryBankAccounts.status, input.status) : undefined,
			search
				? or(
						ilike(treasuryBankAccounts.accountName, `%${search}%`),
						ilike(treasuryBankAccounts.bankName, `%${search}%`),
						ilike(treasuryBankAccounts.accountNo, `%${search}%`)
					)
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(treasuryBankAccounts)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(treasuryBankAccounts.updatedAt), desc(treasuryBankAccounts.id))
				: await query.orderBy(desc(treasuryBankAccounts.updatedAt), desc(treasuryBankAccounts.id))

		return this.hydrateBankAccounts(rows)
	}

	async createBankAccount(
		input: TreasuryBankAccountCreateInput,
		actorId?: string
	): Promise<TreasuryBankAccountOutput> {
		const currencyCode = input.currencyCode?.trim().toUpperCase() || null
		if (currencyCode) {
			await this.getCurrencyRow(currencyCode)
		}

		const cashGlAccountId = input.cashGlAccountId
			? await this.ensureGlAccountId(input.cashGlAccountId)
			: null
		const openingBalance = roundMoney(toNumber(input.openingBalance ?? input.currentBalance ?? "0"))
		const currentBalance = roundMoney(toNumber(input.currentBalance ?? input.openingBalance ?? "0"))

		const now = new Date()
		const [created] = await this.db
			.insert(treasuryBankAccounts)
			.values({
				accountCode: input.accountCode?.trim() || null,
				accountName: input.accountName.trim(),
				bankName: input.bankName.trim(),
				accountNo: input.accountNo.trim(),
				currencyCode,
				cashGlAccountId,
				openingBalance,
				currentBalance,
				lastStatementDate: toDateInput(input.lastStatementDate),
				status: input.status ?? "Active",
				notes: input.notes?.trim() || null,
				createdAt: now,
				updatedAt: now,
			})
			.returning()

		if (!created) {
			throw new BadRequestException("Failed to create treasury bank account.")
		}

		await this.writeAudit("create", "Bank Account", String(created.id), {
			userId: actorId,
			activity: `Created treasury bank account ${created.accountName}`,
			newValues: { accountName: created.accountName, bankName: created.bankName },
		})

		return this.hydrateSingleBankAccount(created)
	}

	async updateBankAccount(
		input: TreasuryBankAccountUpdateInput,
		actorId?: string
	): Promise<TreasuryBankAccountOutput> {
		const existing = await this.getBankAccountRow(input.id)
		const currencyCode =
			input.currencyCode?.trim().toUpperCase() ?? existing.currencyCode ?? undefined
		if (currencyCode) {
			await this.getCurrencyRow(currencyCode)
		}

		const cashGlAccountId =
			input.cashGlAccountId !== undefined
				? input.cashGlAccountId
					? await this.ensureGlAccountId(input.cashGlAccountId)
					: null
				: existing.cashGlAccountId

		const [updated] = await this.db
			.update(treasuryBankAccounts)
			.set({
				accountCode:
					input.accountCode !== undefined ? input.accountCode.trim() || null : existing.accountCode,
				accountName: input.accountName.trim(),
				bankName: input.bankName.trim(),
				accountNo: input.accountNo.trim(),
				currencyCode: currencyCode ?? null,
				cashGlAccountId,
				openingBalance:
					input.openingBalance !== undefined
						? roundMoney(toNumber(input.openingBalance))
						: toNumericString(existing.openingBalance),
				currentBalance: input.currentBalance ?? toNumericString(existing.currentBalance),
				lastStatementDate:
					input.lastStatementDate !== undefined
						? toDateInput(input.lastStatementDate)
						: existing.lastStatementDate,
				status: input.status ?? existing.status,
				notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
				updatedAt: new Date(),
			})
			.where(eq(treasuryBankAccounts.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Treasury bank account #${input.id} not found.`)
		}

		await this.writeAudit("update", "Bank Account", String(updated.id), {
			userId: actorId,
			activity: `Updated treasury bank account ${updated.accountName}`,
		})

		return this.hydrateSingleBankAccount(updated)
	}

	async deactivateBankAccount(id: number, actorId?: string): Promise<TreasuryBankAccountOutput> {
		const existing = await this.getBankAccountRow(id)
		if (existing.status === "Inactive") {
			return this.hydrateSingleBankAccount(existing)
		}

		const [updated] = await this.db
			.update(treasuryBankAccounts)
			.set({ status: "Inactive", updatedAt: new Date() })
			.where(eq(treasuryBankAccounts.id, id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Treasury bank account #${id} not found.`)
		}

		await this.writeAudit("update", "Bank Account", String(updated.id), {
			userId: actorId,
			activity: `Deactivated treasury bank account ${updated.accountName}`,
		})
		return this.hydrateSingleBankAccount(updated)
	}

	async listBankTransactions(
		input: TreasuryBankTransactionListInput
	): Promise<TreasuryBankTransactionOutput[]> {
		const conditions = [
			input.bankAccountId
				? eq(treasuryBankTransactions.bankAccountId, input.bankAccountId)
				: undefined,
			input.isReconciled !== undefined
				? eq(treasuryBankTransactions.isReconciled, input.isReconciled)
				: undefined,
			input.startDate
				? gte(treasuryBankTransactions.transactionDate, new Date(input.startDate))
				: undefined,
			input.endDate
				? lte(treasuryBankTransactions.transactionDate, new Date(input.endDate))
				: undefined,
		].filter(Boolean)

		const query = this.db.select().from(treasuryBankTransactions)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(
							desc(treasuryBankTransactions.transactionDate),
							desc(treasuryBankTransactions.id)
						)
				: await query.orderBy(
						desc(treasuryBankTransactions.transactionDate),
						desc(treasuryBankTransactions.id)
					)

		const transactions = await this.hydrateBankTransactions(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return transactions

		return transactions.filter(transaction =>
			[
				transaction.bankAccountName,
				transaction.bankName,
				transaction.description,
				transaction.referenceNo ?? "",
				transaction.glAccountCode ?? "",
				transaction.glAccountTitle ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async createBankTransaction(
		input: TreasuryBankTransactionCreateInput,
		actorId?: string
	): Promise<TreasuryBankTransactionOutput> {
		if (input.existingJournalReference) return this.registerPostedBankMovement(input, actorId)
		const bankAccount = await this.getBankAccountRow(input.bankAccountId)
		if (bankAccount.status !== "Active") {
			throw new BadRequestException("Only active bank accounts can receive transactions.")
		}

		const glAccountId = input.glAccountId
			? await this.ensureGlAccountId(input.glAccountId)
			: await this.resolveGlAccountIdFromReference(input.referenceNo)
		const transactionDate = new Date(input.transactionDate)
		const debitAmount = toNumber(input.debitAmount)
		const creditAmount = toNumber(input.creditAmount)
		const netChange = creditAmount - debitAmount
		const nextBalance = toNumber(bankAccount.currentBalance) + netChange
		const now = new Date()
		const nextStatementDate = getLatestDate(bankAccount.lastStatementDate, transactionDate)

		const created = await this.db.transaction(async tx => {
			const [transaction] = await tx
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId: input.bankAccountId,
					transactionDate,
					transactionType: input.transactionType,
					description: input.description.trim(),
					debitAmount: roundMoney(debitAmount),
					creditAmount: roundMoney(creditAmount),
					referenceNo: input.referenceNo?.trim() || null,
					glAccountId,
					sourceDocumentType: input.sourceDocumentType?.trim() || null,
					sourceDocumentNo: input.sourceDocumentNo?.trim() || null,
					status: "Posted",
					isReconciled: input.isReconciled ?? false,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!transaction) {
				throw new BadRequestException("Failed to create treasury bank transaction.")
			}

			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(nextBalance),
					lastStatementDate: nextStatementDate,
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, input.bankAccountId))

			const journalEntryId = await this.postTransactionToGl(tx, {
				cashGlAccountId: bankAccount.cashGlAccountId,
				offsetGlAccountId: glAccountId,
				debitAmount,
				creditAmount,
				transactionDate,
				description: input.description.trim(),
				referenceNo: transaction.referenceNo ?? `TRX-${transaction.id}`,
			})
			if (journalEntryId) {
				await tx
					.update(treasuryBankTransactions)
					.set({ journalEntryId, updatedAt: now })
					.where(eq(treasuryBankTransactions.id, transaction.id))
				transaction.journalEntryId = journalEntryId
			}

			return transaction
		})

		await this.writeAudit("post", "Bank Transaction", String(created.id), {
			userId: actorId,
			activity: `Posted ${input.transactionType} transaction on bank account #${input.bankAccountId}`,
			newValues: { transactionType: input.transactionType, journalEntryId: created.journalEntryId },
		})

		return this.hydrateSingleBankTransaction(created)
	}

	private async registerPostedBankMovement(
		input: TreasuryBankTransactionCreateInput,
		actorId?: string
	) {
		const actor = getWorkspaceActor(actorId)
		if (!actor?.companyId)
			throw new BadRequestException("Select the company workspace for the posted AP or AR journal.")
		const isAp = input.transactionType === "AP Payment"
		if (!isAp && input.transactionType !== "AR Collection")
			throw new BadRequestException("Choose AP Payment or AR Collection to link a posted journal.")

		const linked = await this.db.transaction(async tx => {
			const [bank] = await tx
				.select()
				.from(treasuryBankAccounts)
				.where(eq(treasuryBankAccounts.id, input.bankAccountId))
				.for("update")
			if (!bank || bank.status !== "Active" || !bank.cashGlAccountId)
				throw new BadRequestException(
					"Choose an active bank account with a mapped cash GL account."
				)
			const [entry] = await tx
				.select()
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.companyId, actor.companyId!),
						eq(glJournalEntries.referenceNo, input.existingJournalReference!),
						actor.branchId ? eq(glJournalEntries.branchId, actor.branchId) : undefined
					)
				)
				.for("update")
			const matchingSource =
				entry &&
				(isAp
					? ["ap_voucher_payment", "ap_voucher_reversal"].includes(entry.sourceDocumentType ?? "")
					: entry.sourceModule === "payments" || entry.sourceModule === "acknowledgements")
			if (!entry || !matchingSource || !["posted", "reversed"].includes(entry.status.toLowerCase()))
				throw new NotFoundException("The posted AP or AR journal was not found in this workspace.")
			if (entry.currencyCode && bank.currencyCode && entry.currencyCode !== bank.currencyCode)
				throw new BadRequestException("The journal and bank account currencies must match.")
			const lines = await tx
				.select()
				.from(glJournalEntryLines)
				.where(
					and(
						eq(glJournalEntryLines.entryId, entry.id),
						eq(glJournalEntryLines.accountId, bank.cashGlAccountId)
					)
				)
			const cents = (amount: string) => Math.round(Number(amount) * 100)
			const net = lines.reduce(
				(sum, line) => sum + cents(line.debitAmount) - cents(line.creditAmount),
				0
			)
			if (
				!net ||
				net !== cents(input.creditAmount) - cents(input.debitAmount) ||
				businessDateKey(entry.entryDate) !== input.transactionDate
			)
				throw new BadRequestException(
					"The bank movement date and amount must match the journal's mapped bank account line."
				)
			const [existing] = await tx
				.select()
				.from(treasuryBankTransactions)
				.where(eq(treasuryBankTransactions.journalEntryId, entry.id))
				.limit(1)
			if (existing) {
				if (
					existing.bankAccountId === bank.id &&
					existing.transactionType === input.transactionType &&
					cents(existing.creditAmount) - cents(existing.debitAmount) === net
				)
					return existing
				throw new BadRequestException("This journal is already linked to a bank movement.")
			}

			const sourceId = Number(entry.sourceDocumentId)
			const [source] =
				Number.isSafeInteger(sourceId) && sourceId > 0
					? isAp
						? await tx
								.select({ reference: apVouchers.paymentReference })
								.from(apVouchers)
								.where(and(eq(apVouchers.id, sourceId), eq(apVouchers.companyId, actor.companyId!)))
						: await tx
								.select({ reference: salesPayments.referenceNo })
								.from(salesPayments)
								.where(eq(salesPayments.id, sourceId))
					: []
			const now = new Date()
			const [movement] = await tx
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId: bank.id,
					transactionDate: new Date(`${input.transactionDate}T00:00:00Z`),
					transactionType: input.transactionType,
					description: input.description.trim(),
					debitAmount: roundMoney(Math.max(-net, 0) / 100),
					creditAmount: roundMoney(Math.max(net, 0) / 100),
					referenceNo: input.referenceNo?.trim() || source?.reference || entry.sourceReference,
					glAccountId: bank.cashGlAccountId,
					journalEntryId: entry.id,
					sourceDocumentType: isAp ? "Linked AP Payment" : "Linked AR Collection",
					sourceDocumentNo: entry.sourceReference ?? entry.referenceNo,
					status: "Posted",
					createdAt: now,
					updatedAt: now,
				})
				.returning()
			if (!movement) throw new BadRequestException("Unable to register this bank movement.")
			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(toNumber(bank.currentBalance) + net / 100),
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, bank.id))
			await tx.insert(auditLogs).values({
				userId: actor.id,
				companyId: actor.companyId,
				branchId: actor.branchId ?? null,
				module: "treasury",
				action: "post",
				entityName: "Bank Transaction",
				entityId: String(movement.id),
				activity: `Linked bank movement ${movement.id} to journal ${entry.referenceNo}`,
			})
			return movement
		})
		return this.hydrateSingleBankTransaction(linked)
	}

	async createTransfer(
		input: TreasuryTransferInput,
		actorId?: string
	): Promise<TreasuryTransferOutput> {
		if (input.fromBankAccountId === input.toBankAccountId) {
			throw new BadRequestException("Source and destination accounts must be different.")
		}

		const fromAccount = await this.getBankAccountRow(input.fromBankAccountId)
		const toAccount = await this.getBankAccountRow(input.toBankAccountId)
		if (fromAccount.status !== "Active" || toAccount.status !== "Active") {
			throw new BadRequestException("Both bank accounts must be active to record a transfer.")
		}

		const amount = toNumber(input.amount)
		if (amount <= 0.009) {
			throw new BadRequestException("Transfer amount must be greater than zero.")
		}

		const transactionDate = new Date(input.transactionDate)
		const now = new Date()
		const transferGroupRef = input.referenceNo?.trim() || `TRF-${now.getTime()}`
		const description = input.description.trim()
		const nextStatementDate = (account: TreasuryBankAccountRow) =>
			getLatestDate(account.lastStatementDate, transactionDate)

		const { fromTransaction, toTransaction } = await this.db.transaction(async tx => {
			const [outLeg] = await tx
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId: fromAccount.id,
					transactionDate,
					transactionType: "Transfer",
					description: `Transfer to ${toAccount.accountName}: ${description}`,
					debitAmount: roundMoney(amount),
					creditAmount: "0.00",
					referenceNo: transferGroupRef,
					glAccountId: fromAccount.cashGlAccountId,
					transferGroupRef,
					status: "Posted",
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			const [inLeg] = await tx
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId: toAccount.id,
					transactionDate,
					transactionType: "Transfer",
					description: `Transfer from ${fromAccount.accountName}: ${description}`,
					debitAmount: "0.00",
					creditAmount: roundMoney(amount),
					referenceNo: transferGroupRef,
					glAccountId: toAccount.cashGlAccountId,
					transferGroupRef,
					status: "Posted",
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!outLeg || !inLeg) {
				throw new BadRequestException("Failed to record the treasury transfer.")
			}

			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(toNumber(fromAccount.currentBalance) - amount),
					lastStatementDate: nextStatementDate(fromAccount),
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, fromAccount.id))
			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(toNumber(toAccount.currentBalance) + amount),
					lastStatementDate: nextStatementDate(toAccount),
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, toAccount.id))

			// One balanced journal entry: debit destination cash, credit source cash.
			const journalEntryId = await this.postTransactionToGl(tx, {
				cashGlAccountId: toAccount.cashGlAccountId,
				offsetGlAccountId: fromAccount.cashGlAccountId,
				debitAmount: 0,
				creditAmount: amount,
				transactionDate,
				description: `Bank transfer ${transferGroupRef}`,
				referenceNo: transferGroupRef,
			})
			if (journalEntryId) {
				await tx
					.update(treasuryBankTransactions)
					.set({ journalEntryId, updatedAt: now })
					.where(inArray(treasuryBankTransactions.id, [outLeg.id, inLeg.id]))
				outLeg.journalEntryId = journalEntryId
				inLeg.journalEntryId = journalEntryId
			}

			return { fromTransaction: outLeg, toTransaction: inLeg }
		})

		await this.writeAudit("post", "Bank Transfer", transferGroupRef, {
			userId: actorId,
			activity: `Recorded transfer of ${roundMoney(amount)} from ${fromAccount.accountName} to ${toAccount.accountName}`,
			newValues: { transferGroupRef, amount: roundMoney(amount) },
		})

		const [fromHydrated, toHydrated] = await Promise.all([
			this.hydrateSingleBankTransaction(fromTransaction),
			this.hydrateSingleBankTransaction(toTransaction),
		])

		return {
			transferGroupRef,
			fromTransaction: fromHydrated,
			toTransaction: toHydrated,
		}
	}

	async reverseTransaction(
		input: TreasuryReverseInput,
		actorId?: string
	): Promise<TreasuryBankTransactionOutput> {
		const original = await this.getTransactionRow(input.id)
		if (
			original.sourceDocumentType?.startsWith("Linked ") ||
			[
				"ap_voucher_payment",
				"ap_voucher_reversal",
				"sales_payment",
				"acknowledgement_receipt",
			].includes(original.sourceDocumentType ?? "")
		)
			throw new BadRequestException(
				"Reverse the AP or AR transaction first, then link its posted reversal journal."
			)
		if (original.status === "Reversed") {
			throw new BadRequestException("This transaction has already been reversed.")
		}
		if (original.reversalOfId) {
			throw new BadRequestException("A reversal entry cannot itself be reversed.")
		}

		const bankAccount = await this.getBankAccountRow(original.bankAccountId)
		const reversalDebit = toNumber(original.creditAmount)
		const reversalCredit = toNumber(original.debitAmount)
		const netChange = reversalCredit - reversalDebit
		const now = new Date()

		const created = await this.db.transaction(async tx => {
			const [reversal] = await tx
				.insert(treasuryBankTransactions)
				.values({
					bankAccountId: original.bankAccountId,
					transactionDate: now,
					transactionType: original.transactionType,
					description: `Reversal of #${original.id}: ${input.reason.trim()}`,
					debitAmount: roundMoney(reversalDebit),
					creditAmount: roundMoney(reversalCredit),
					referenceNo: original.referenceNo ? `${original.referenceNo}-REV` : null,
					glAccountId: original.glAccountId,
					reversalOfId: original.id,
					status: "Posted",
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!reversal) {
				throw new BadRequestException("Failed to reverse the treasury transaction.")
			}

			await tx
				.update(treasuryBankTransactions)
				.set({ status: "Reversed", updatedAt: now })
				.where(eq(treasuryBankTransactions.id, original.id))

			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(toNumber(bankAccount.currentBalance) + netChange),
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, original.bankAccountId))

			const journalEntryId = await this.postTransactionToGl(tx, {
				cashGlAccountId: bankAccount.cashGlAccountId,
				offsetGlAccountId: original.glAccountId,
				debitAmount: reversalDebit,
				creditAmount: reversalCredit,
				transactionDate: now,
				description: reversal.description,
				referenceNo: reversal.referenceNo ?? `REV-${reversal.id}`,
			})
			if (journalEntryId) {
				await tx
					.update(treasuryBankTransactions)
					.set({ journalEntryId, updatedAt: now })
					.where(eq(treasuryBankTransactions.id, reversal.id))
				reversal.journalEntryId = journalEntryId
			}

			return reversal
		})

		await this.writeAudit("void", "Bank Transaction", String(original.id), {
			userId: actorId,
			activity: `Reversed transaction #${original.id}: ${input.reason.trim()}`,
			oldValues: { status: "Posted" },
			newValues: { status: "Reversed", reversalId: created.id },
		})

		return this.hydrateSingleBankTransaction(created)
	}

	async deleteTransaction(
		input: TreasuryDeleteInput,
		actorId?: string
	): Promise<TreasuryDeleteOutput> {
		const transaction = await this.getTransactionRow(input.id)
		if (transaction.isReconciled) {
			throw new BadRequestException("Reconciled bank transactions cannot be deleted.")
		}
		if (transaction.status === "Posted" && transaction.journalEntryId) {
			throw new BadRequestException(
				"Posted bank transactions cannot be deleted; reverse them instead."
			)
		}
		if (transaction.reversalOfId) {
			throw new BadRequestException("Reversal entries cannot be deleted.")
		}

		const bankAccount = await this.getBankAccountRow(transaction.bankAccountId)
		const netChange = toNumber(transaction.creditAmount) - toNumber(transaction.debitAmount)
		const now = new Date()

		await this.db.transaction(async tx => {
			await tx
				.delete(treasuryBankTransactions)
				.where(eq(treasuryBankTransactions.id, transaction.id))
			await tx
				.update(treasuryBankAccounts)
				.set({
					currentBalance: roundMoney(toNumber(bankAccount.currentBalance) - netChange),
					updatedAt: now,
				})
				.where(eq(treasuryBankAccounts.id, transaction.bankAccountId))
		})

		await this.writeAudit("delete", "Bank Transaction", String(transaction.id), {
			userId: actorId,
			activity: `Deleted unposted transaction #${transaction.id}`,
		})

		return { id: transaction.id }
	}

	async importBankStatement(
		input: TreasuryBankStatementImportInput,
		actorId?: string
	): Promise<TreasuryBankStatementImportOutput> {
		const bankAccount = await this.getBankAccountRow(input.bankAccountId)
		if (bankAccount.status !== "Active") {
			throw new BadRequestException("Only active bank accounts can import bank statements.")
		}

		const parsedRows = this.parseStatementRows(input.csvContent)
		if (parsedRows.length === 0) {
			throw new BadRequestException("The uploaded CSV does not contain any importable rows.")
		}

		const existingRows = await this.db
			.select({
				transactionDate: treasuryBankTransactions.transactionDate,
				description: treasuryBankTransactions.description,
				debitAmount: treasuryBankTransactions.debitAmount,
				creditAmount: treasuryBankTransactions.creditAmount,
				referenceNo: treasuryBankTransactions.referenceNo,
			})
			.from(treasuryBankTransactions)
			.where(eq(treasuryBankTransactions.bankAccountId, input.bankAccountId))

		const seenDuplicateKeys = new Set(
			existingRows.map(row =>
				buildDuplicateKey({
					transactionDate: toDateOnly(row.transactionDate) ?? "",
					description: row.description,
					debitAmount: row.debitAmount,
					creditAmount: row.creditAmount,
					referenceNo: row.referenceNo,
				})
			)
		)
		const referenceCache = new Map<string, number | null>()

		let skippedCount = 0
		let duplicateCount = 0
		let matchedGlCount = 0
		let unmatchedGlCount = 0
		let totalDebits = 0
		let totalCredits = 0
		let latestTransactionDate: Date | null = null

		const now = new Date()
		const importValues: Array<typeof treasuryBankTransactions.$inferInsert> = []

		for (const row of parsedRows) {
			const duplicateKey = buildDuplicateKey(row)
			if (seenDuplicateKeys.has(duplicateKey)) {
				skippedCount += 1
				duplicateCount += 1
				continue
			}
			seenDuplicateKeys.add(duplicateKey)

			const normalizedReference = row.referenceNo ? normalizeReference(row.referenceNo) : ""
			let glAccountId: number | null = null
			if (normalizedReference) {
				if (!referenceCache.has(normalizedReference)) {
					referenceCache.set(
						normalizedReference,
						await this.resolveGlAccountIdFromReference(normalizedReference)
					)
				}
				glAccountId = referenceCache.get(normalizedReference) ?? null
			}

			if (glAccountId) {
				matchedGlCount += 1
			} else {
				unmatchedGlCount += 1
			}

			const debitAmount = toNumber(row.debitAmount)
			const creditAmount = toNumber(row.creditAmount)
			totalDebits += debitAmount
			totalCredits += creditAmount
			latestTransactionDate = getLatestDate(latestTransactionDate, new Date(row.transactionDate))

			importValues.push({
				bankAccountId: input.bankAccountId,
				transactionDate: new Date(row.transactionDate),
				description: row.description,
				debitAmount: roundMoney(debitAmount),
				creditAmount: roundMoney(creditAmount),
				referenceNo: row.referenceNo,
				glAccountId,
				isReconciled: false,
				createdAt: now,
				updatedAt: now,
			})
		}

		if (importValues.length > 0) {
			await this.db.transaction(async tx => {
				await tx.insert(treasuryBankTransactions).values(importValues)
				await tx
					.update(treasuryBankAccounts)
					.set({
						currentBalance: roundMoney(
							toNumber(bankAccount.currentBalance) + totalCredits - totalDebits
						),
						lastStatementDate: getLatestDate(bankAccount.lastStatementDate, latestTransactionDate),
						updatedAt: now,
					})
					.where(eq(treasuryBankAccounts.id, input.bankAccountId))
			})
			await this.writeAudit("create", "Bank Transaction Import", String(bankAccount.id), {
				userId: actorId,
				activity: `Imported ${importValues.length} bank movements on account #${bankAccount.id}`,
				newValues: { importedCount: importValues.length, fileName: input.fileName },
			})
		}

		return {
			bankAccountId: input.bankAccountId,
			fileName: input.fileName,
			importedCount: importValues.length,
			skippedCount,
			duplicateCount,
			matchedGlCount,
			unmatchedGlCount,
			totalDebits: roundMoney(totalDebits),
			totalCredits: roundMoney(totalCredits),
			latestTransactionDate: toDateOnly(latestTransactionDate),
		}
	}

	async getCashPosition(input: TreasuryCashPositionInput): Promise<TreasuryCashPositionOutput> {
		const activeBankAccounts = await this.db
			.select()
			.from(treasuryBankAccounts)
			.where(eq(treasuryBankAccounts.status, "Active"))
			.orderBy(desc(treasuryBankAccounts.currentBalance), desc(treasuryBankAccounts.id))

		const fundReleaseRows = input.fiscalYear
			? await this.db
					.select({
						status: fundReleaseRecords.status,
						totalAmount: fundReleaseRecords.totalAmount,
					})
					.from(fundReleaseRecords)
					.where(eq(fundReleaseRecords.fiscalYear, input.fiscalYear))
			: await this.db
					.select({
						status: fundReleaseRecords.status,
						totalAmount: fundReleaseRecords.totalAmount,
					})
					.from(fundReleaseRecords)

		const totalBankBalance = activeBankAccounts.reduce(
			(sum, account) => sum + toNumber(account.currentBalance),
			0
		)
		const pendingReleaseAmount = fundReleaseRows.reduce((sum, row) => {
			if (!PENDING_RELEASE_STATUSES.has(row.status)) return sum
			return sum + toNumber(row.totalAmount)
		}, 0)

		return {
			generatedAt: new Date().toISOString(),
			activeAccountCount: activeBankAccounts.length,
			totalBankBalance: roundMoney(totalBankBalance),
			pendingReleaseAmount: roundMoney(pendingReleaseAmount),
			availableBalance: roundMoney(totalBankBalance - pendingReleaseAmount),
			accounts: activeBankAccounts.map(account => ({
				bankAccountId: account.id,
				accountName: account.accountName,
				bankName: account.bankName,
				currencyCode: account.currencyCode ?? null,
				currentBalance: toNumericString(account.currentBalance),
				lastStatementDate: toDateOnly(account.lastStatementDate),
				status: account.status as TreasuryCashPositionOutput["accounts"][number]["status"],
			})),
		}
	}

	async listReleaseUtilization(
		input: TreasuryReleaseUtilizationInput
	): Promise<TreasuryReleaseUtilizationOutput[]> {
		const conditions = [
			input.fiscalYear ? eq(fundReleaseRecords.fiscalYear, input.fiscalYear) : undefined,
			input.status
				? eq(fundReleaseRecords.status, input.status as FundReleaseRow["status"])
				: undefined,
		].filter(Boolean)

		const releaseRows =
			conditions.length > 0
				? await this.db
						.select()
						.from(fundReleaseRecords)
						.where(and(...conditions))
						.orderBy(desc(fundReleaseRecords.createdAt), desc(fundReleaseRecords.id))
				: await this.db
						.select()
						.from(fundReleaseRecords)
						.orderBy(desc(fundReleaseRecords.createdAt), desc(fundReleaseRecords.id))

		if (releaseRows.length === 0) return []

		const releaseIds = releaseRows.map(row => row.id)
		const releaseRefs = releaseRows.map(row => row.referenceNo)
		const [releaseLineRows, expenditureRows] = await Promise.all([
			this.db
				.select()
				.from(fundReleaseLineItems)
				.where(inArray(fundReleaseLineItems.recordId, releaseIds)),
			releaseRefs.length > 0
				? this.db
						.select()
						.from(expenditureReportRecords)
						.where(inArray(expenditureReportRecords.linkedFundReleaseRef, releaseRefs))
				: Promise.resolve([]),
		])

		const utilizedExpenditureRows = expenditureRows.filter(
			row => row.linkedFundReleaseRef && UTILIZED_EXPENDITURE_STATUSES.has(row.status)
		)
		const expenditureIds = utilizedExpenditureRows.map(row => row.id)
		const expenditureLineRows =
			expenditureIds.length > 0
				? await this.db
						.select()
						.from(expenditureReportLineItems)
						.where(inArray(expenditureReportLineItems.recordId, expenditureIds))
				: []

		const releaseById = new Map(releaseRows.map(row => [row.id, row] as const))
		const expenditureById = new Map(utilizedExpenditureRows.map(row => [row.id, row] as const))
		const summaries = new Map<
			string,
			{
				fundReleaseReference: string
				fundReleaseTitle: string
				departmentName: string
				fiscalYear: string
				fundSource: string
				releaseStatus: string
				releasedAmount: number
				utilizedAmount: number
				linkedExpenditureRefs: Set<string>
			}
		>()

		for (const line of releaseLineRows) {
			const release = releaseById.get(line.recordId)
			if (!release) continue
			const key = `${release.referenceNo}::${line.fundSource}`
			const summary = summaries.get(key) ?? {
				fundReleaseReference: release.referenceNo,
				fundReleaseTitle: release.title,
				departmentName: release.departmentName,
				fiscalYear: release.fiscalYear,
				fundSource: line.fundSource,
				releaseStatus: release.status,
				releasedAmount: 0,
				utilizedAmount: 0,
				linkedExpenditureRefs: new Set<string>(),
			}
			summary.releasedAmount += toNumber(line.amount)
			summaries.set(key, summary)
		}

		for (const line of expenditureLineRows) {
			const expenditure = expenditureById.get(line.recordId)
			const linkedFundReleaseRef = expenditure?.linkedFundReleaseRef
			if (!expenditure || !linkedFundReleaseRef) continue
			const key = `${linkedFundReleaseRef}::${line.fundSource}`
			const summary = summaries.get(key)
			if (!summary) continue
			summary.utilizedAmount += toNumber(line.amount)
			summary.linkedExpenditureRefs.add(expenditure.referenceNo)
		}

		const rows = Array.from(summaries.values()).map(summary => ({
			fundReleaseReference: summary.fundReleaseReference,
			fundReleaseTitle: summary.fundReleaseTitle,
			departmentName: summary.departmentName,
			fiscalYear: summary.fiscalYear,
			fundSource: summary.fundSource,
			releaseStatus: summary.releaseStatus,
			releasedAmount: roundMoney(summary.releasedAmount),
			utilizedAmount: roundMoney(summary.utilizedAmount),
			availableAmount: roundMoney(summary.releasedAmount - summary.utilizedAmount),
			utilizationRate:
				summary.releasedAmount > 0
					? Number(((summary.utilizedAmount / summary.releasedAmount) * 100).toFixed(2))
					: 0,
			linkedExpenditureCount: summary.linkedExpenditureRefs.size,
		}))

		const search = input.search?.trim().toLowerCase()
		const filteredRows = !search
			? rows
			: rows.filter(row =>
					[
						row.fundReleaseReference,
						row.fundReleaseTitle,
						row.departmentName,
						row.fiscalYear,
						row.fundSource,
						row.releaseStatus,
					]
						.join(" ")
						.toLowerCase()
						.includes(search)
				)

		return filteredRows.sort((left, right) => {
			if (left.fiscalYear !== right.fiscalYear) {
				return right.fiscalYear.localeCompare(left.fiscalYear)
			}
			if (left.fundReleaseReference !== right.fundReleaseReference) {
				return right.fundReleaseReference.localeCompare(left.fundReleaseReference)
			}
			return left.fundSource.localeCompare(right.fundSource)
		})
	}

	private async hydrateBankAccounts(rows: TreasuryBankAccountRow[]) {
		if (rows.length === 0) return []

		const cashGlAccountIds = Array.from(
			new Set(rows.flatMap(row => (row.cashGlAccountId ? [row.cashGlAccountId] : [])))
		)
		const cashGlAccountRows =
			cashGlAccountIds.length > 0
				? await this.db
						.select()
						.from(financeChartAccounts)
						.where(inArray(financeChartAccounts.id, cashGlAccountIds))
				: []
		const cashGlAccountById = new Map(cashGlAccountRows.map(row => [row.id, row] as const))

		return rows.map(row => {
			const cashGlAccount = row.cashGlAccountId
				? cashGlAccountById.get(row.cashGlAccountId)
				: undefined
			return {
				id: row.id,
				accountCode: row.accountCode ?? null,
				accountName: row.accountName,
				bankName: row.bankName,
				accountNo: row.accountNo,
				currencyCode: row.currencyCode ?? null,
				cashGlAccountId: row.cashGlAccountId ?? null,
				cashGlAccountCode: cashGlAccount?.accountCode ?? null,
				cashGlAccountTitle: cashGlAccount?.title ?? null,
				openingBalance: toNumericString(row.openingBalance),
				currentBalance: toNumericString(row.currentBalance),
				lastStatementDate: toDateOnly(row.lastStatementDate),
				status: row.status as TreasuryBankAccountOutput["status"],
				notes: row.notes ?? null,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
			}
		})
	}

	private async hydrateSingleBankAccount(row: TreasuryBankAccountRow) {
		const [account] = await this.hydrateBankAccounts([row])
		if (!account) {
			throw new NotFoundException(`Treasury bank account #${row.id} not found.`)
		}
		return account
	}

	private async hydrateBankTransactions(rows: TreasuryBankTransactionRow[]) {
		if (rows.length === 0) return []

		const bankAccountIds = Array.from(new Set(rows.map(row => row.bankAccountId)))
		const glAccountIds = Array.from(
			new Set(rows.flatMap(row => (row.glAccountId ? [row.glAccountId] : [])))
		)

		const [bankAccountRows, glAccountRows] = await Promise.all([
			this.db
				.select()
				.from(treasuryBankAccounts)
				.where(inArray(treasuryBankAccounts.id, bankAccountIds)),
			glAccountIds.length > 0
				? this.db
						.select()
						.from(financeChartAccounts)
						.where(inArray(financeChartAccounts.id, glAccountIds))
				: Promise.resolve([]),
		])

		const bankAccountById = new Map(bankAccountRows.map(row => [row.id, row] as const))
		const glAccountById = new Map(glAccountRows.map(row => [row.id, row] as const))

		return rows.map(row => {
			const bankAccount = bankAccountById.get(row.bankAccountId)
			const glAccount = row.glAccountId ? glAccountById.get(row.glAccountId) : undefined

			return {
				id: row.id,
				bankAccountId: row.bankAccountId,
				bankAccountName: bankAccount?.accountName ?? "",
				bankName: bankAccount?.bankName ?? "",
				currencyCode: bankAccount?.currencyCode ?? null,
				transactionDate: toDateOnly(row.transactionDate) ?? "",
				transactionType: row.transactionType as TreasuryBankTransactionOutput["transactionType"],
				description: row.description,
				debitAmount: toNumericString(row.debitAmount),
				creditAmount: toNumericString(row.creditAmount),
				referenceNo: row.referenceNo ?? null,
				glAccountId: row.glAccountId ?? null,
				glAccountCode: glAccount?.accountCode ?? null,
				glAccountTitle: glAccount?.title ?? null,
				journalEntryId: row.journalEntryId ?? null,
				sourceDocumentType: row.sourceDocumentType ?? null,
				sourceDocumentNo: row.sourceDocumentNo ?? null,
				transferGroupRef: row.transferGroupRef ?? null,
				reversalOfId: row.reversalOfId ?? null,
				status: row.status as TreasuryBankTransactionOutput["status"],
				isReconciled: row.isReconciled,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
			}
		})
	}

	private async hydrateSingleBankTransaction(row: TreasuryBankTransactionRow) {
		const [transaction] = await this.hydrateBankTransactions([row])
		if (!transaction) {
			throw new NotFoundException(`Treasury bank transaction #${row.id} not found.`)
		}
		return transaction
	}

	private async getBankAccountRow(id: number) {
		const [row] = await this.db
			.select()
			.from(treasuryBankAccounts)
			.where(eq(treasuryBankAccounts.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Treasury bank account #${id} not found.`)
		}
		return row
	}

	private async getTransactionRow(id: number) {
		const [row] = await this.db
			.select()
			.from(treasuryBankTransactions)
			.where(eq(treasuryBankTransactions.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Treasury bank transaction #${id} not found.`)
		}
		return row
	}

	/**
	 * Posts a treasury movement to the general ledger as a balanced journal entry:
	 * the bank's cash account vs the transaction's offset account. Money in (credit)
	 * debits cash; money out (debit) credits cash. Skips when either account is unset.
	 */
	private async postTransactionToGl(
		tx: TreasuryTx,
		params: {
			cashGlAccountId: number | null
			offsetGlAccountId: number | null
			debitAmount: number
			creditAmount: number
			transactionDate: Date
			description: string
			referenceNo: string
		}
	): Promise<number | null> {
		if (!params.cashGlAccountId || !params.offsetGlAccountId) return null
		if (params.cashGlAccountId === params.offsetGlAccountId) return null

		const fiscalYear = String(params.transactionDate.getFullYear())
		const period = `${fiscalYear}-${String(params.transactionDate.getMonth() + 1).padStart(2, "0")}`
		const referenceNo = await this.generateJournalReferenceNo(tx, fiscalYear)
		const now = new Date()

		const [entry] = await tx
			.insert(glJournalEntries)
			.values({
				entryDate: params.transactionDate,
				description: params.description,
				referenceNo,
				period,
				status: "Posted",
				fiscalYear,
				createdAt: now,
				updatedAt: now,
			})
			.returning()

		if (!entry) return null

		const cashDebit = roundMoney(params.creditAmount)
		const cashCredit = roundMoney(params.debitAmount)
		const lineAmount = roundMoney(Math.abs(params.creditAmount - params.debitAmount))

		await tx.insert(glJournalEntryLines).values([
			{
				entryId: entry.id,
				lineNo: 1,
				accountId: params.cashGlAccountId,
				debitAmount: cashDebit,
				creditAmount: cashCredit,
				currencyAmount: lineAmount,
				createdAt: now,
				updatedAt: now,
			},
			{
				entryId: entry.id,
				lineNo: 2,
				accountId: params.offsetGlAccountId,
				debitAmount: cashCredit,
				creditAmount: cashDebit,
				currencyAmount: lineAmount,
				createdAt: now,
				updatedAt: now,
			},
		])

		return entry.id
	}

	private async generateJournalReferenceNo(tx: TreasuryTx, fiscalYear: string): Promise<string> {
		const prefix = `TRY-JE-${fiscalYear}-`
		const rows = await tx
			.select({ referenceNo: glJournalEntries.referenceNo })
			.from(glJournalEntries)
			.where(ilike(glJournalEntries.referenceNo, `${prefix}%`))

		const max = rows.reduce((currentMax, row) => {
			const next = Number(row.referenceNo.slice(prefix.length))
			return Number.isFinite(next) && next > currentMax ? next : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(4, "0")}`
	}

	private async writeAudit(
		action: "create" | "update" | "delete" | "post" | "void",
		entityName: string,
		entityId: string,
		extra: {
			activity: string
			userId?: string
			oldValues?: Record<string, unknown>
			newValues?: Record<string, unknown>
		}
	) {
		try {
			const actor = getWorkspaceActor(extra.userId)
			await this.db.insert(auditLogs).values({
				userId: extra.userId ?? null,
				userName: actor?.name ?? null,
				companyId: actor?.companyId ?? null,
				branchId: actor?.branchId ?? null,
				action,
				module: "treasury",
				entityName,
				entityId,
				activity: extra.activity,
				oldValues: extra.oldValues ?? null,
				newValues: extra.newValues ?? null,
				createdAt: new Date(),
			})
		} catch {
			// Audit logging must never break the underlying treasury operation.
		}
	}

	private async getCurrencyRow(currencyCode: string) {
		const [row] = await this.db
			.select()
			.from(glCurrencies)
			.where(eq(glCurrencies.currencyCode, currencyCode))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Currency ${currencyCode} not found.`)
		}
		return row
	}

	private async ensureGlAccountId(id: number) {
		const [row] = await this.db
			.select()
			.from(financeChartAccounts)
			.where(eq(financeChartAccounts.id, id))
			.limit(1)

		if (!row || !row.isActive) {
			throw new NotFoundException(`Finance chart account #${id} not found.`)
		}

		return row.id
	}

	private async resolveGlAccountIdFromReference(referenceNo?: string | null) {
		const normalizedReference = normalizeReference(referenceNo)
		if (!normalizedReference) return null

		const [entry] = await this.db
			.select({ id: glJournalEntries.id })
			.from(glJournalEntries)
			.where(ilike(glJournalEntries.referenceNo, normalizedReference))
			.limit(1)
		if (!entry) return null

		const lineRows = await this.db
			.select({
				lineNo: glJournalEntryLines.lineNo,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				title: financeChartAccounts.title,
				classification: financeChartAccounts.classification,
			})
			.from(glJournalEntryLines)
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.where(eq(glJournalEntryLines.entryId, entry.id))

		const candidates = lineRows
			.filter(
				(row): row is typeof row & { accountId: number } =>
					typeof row.accountId === "number" && Number.isFinite(row.accountId)
			)
			.map(row => ({
				accountId: row.accountId,
				lineNo: row.lineNo,
				score: CASH_ACCOUNT_KEYWORDS.some(keyword =>
					`${row.accountCode ?? ""} ${row.title ?? ""}`.toLowerCase().includes(keyword)
				)
					? 3
					: row.classification?.toLowerCase() === "asset"
						? 2
						: 1,
			}))
			.sort((left, right) => right.score - left.score || left.lineNo - right.lineNo)

		return candidates[0]?.accountId ?? null
	}

	private parseStatementRows(csvContent: string): ParsedStatementRow[] {
		const csvRows = parseCsvRows(csvContent)
		if (csvRows.length === 0) return []

		const firstRow = csvRows[0] ?? []
		const headerIndexes = {
			date: resolveColumnIndex(firstRow, [
				"date",
				"transaction date",
				"transaction_date",
				"posting date",
				"value date",
			]),
			description: resolveColumnIndex(firstRow, ["description", "details", "particulars", "memo"]),
			debit: resolveColumnIndex(firstRow, ["debit", "debits", "withdrawal", "outflow"]),
			credit: resolveColumnIndex(firstRow, ["credit", "credits", "deposit", "inflow"]),
			reference: resolveColumnIndex(firstRow, [
				"reference",
				"reference no",
				"reference_no",
				"ref",
				"check no",
				"check_no",
			]),
		}

		const hasHeader =
			headerIndexes.date >= 0 &&
			headerIndexes.description >= 0 &&
			headerIndexes.debit >= 0 &&
			headerIndexes.credit >= 0

		if (!hasHeader && firstRow.length < 4) {
			throw new BadRequestException(
				"Treasury statement CSV must include either a header row or columns ordered as date, description, debit, credit, reference."
			)
		}

		const rows = hasHeader ? csvRows.slice(1) : csvRows
		const indexes = hasHeader
			? headerIndexes
			: { date: 0, description: 1, debit: 2, credit: 3, reference: 4 }

		const parsedRows: ParsedStatementRow[] = []
		for (const row of rows) {
			const rawDate = row[indexes.date] ?? ""
			const rawDescription = row[indexes.description] ?? ""
			const rawDebit = row[indexes.debit] ?? ""
			const rawCredit = row[indexes.credit] ?? ""
			const rawReference = indexes.reference >= 0 ? (row[indexes.reference] ?? "") : ""

			if (![rawDate, rawDescription, rawDebit, rawCredit, rawReference].some(cell => cell.trim())) {
				continue
			}

			const transactionDate = normalizeDateString(rawDate)
			const description = rawDescription.trim().replace(/\s+/g, " ")
			const debitAmount = parseAmount(rawDebit)
			const creditAmount = parseAmount(rawCredit)

			if (
				!transactionDate ||
				description.length === 0 ||
				!Number.isFinite(debitAmount) ||
				!Number.isFinite(creditAmount) ||
				debitAmount < 0 ||
				creditAmount < 0 ||
				(debitAmount === 0 && creditAmount === 0) ||
				(debitAmount > 0 && creditAmount > 0)
			) {
				continue
			}

			parsedRows.push({
				transactionDate,
				description,
				debitAmount: roundMoney(debitAmount),
				creditAmount: roundMoney(creditAmount),
				referenceNo: rawReference.trim() || null,
			})
		}

		return parsedRows
	}
}
