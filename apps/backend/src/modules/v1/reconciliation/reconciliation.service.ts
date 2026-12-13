import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	reconciliationAuditEvents,
	reconciliationItems,
	reconciliationSessions,
	treasuryBankAccounts,
	treasuryBankTransactions,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SessionOutput = V1Outputs["reconciliationSessions"]["list"][number]
type ItemOutput = V1Outputs["reconciliationItems"]["list"][number]
type AuditEventOutput = V1Outputs["reconciliationSessions"]["listAuditEvents"][number]

type ListSessionsInput = NonNullable<V1Inputs["reconciliationSessions"]["list"]>
type CreateSessionInput = V1Inputs["reconciliationSessions"]["create"]
type ImportStatementInput = V1Inputs["reconciliationSessions"]["importStatement"]
type AutoMatchInput = V1Inputs["reconciliationSessions"]["autoMatch"]
type CompleteSessionInput = V1Inputs["reconciliationSessions"]["complete"]
type ReopenSessionInput = V1Inputs["reconciliationSessions"]["reopen"]
type ExportSessionInput = V1Inputs["reconciliationSessions"]["exportCsv"]
type ExportSessionOutput = V1Outputs["reconciliationSessions"]["exportCsv"]
type ListAuditEventsInput = V1Inputs["reconciliationSessions"]["listAuditEvents"]
type ListItemsInput = NonNullable<V1Inputs["reconciliationItems"]["list"]>
type ManualMatchInput = V1Inputs["reconciliationItems"]["manualMatch"]
type UnmatchInput = V1Inputs["reconciliationItems"]["unmatch"]
type ResolveExceptionInput = V1Inputs["reconciliationItems"]["resolveException"]

type SessionRow = typeof reconciliationSessions.$inferSelect
type ItemRow = typeof reconciliationItems.$inferSelect
type BankAccountRow = typeof treasuryBankAccounts.$inferSelect

type StatementRow = {
	transactionDate: string
	amount: string
	reference: string | null
	description: string | null
}

type RankedMatch = {
	statementItem: ItemRow
	bookItem: ItemRow
	score: number
	exactReference: boolean
	exactDate: boolean
	amountDelta: number
	dateDelta: number
}

const EXCEPTION_HEAVY_THRESHOLD = 3
const MS_PER_DAY = 24 * 60 * 60 * 1000

function toIsoOrNull(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function toIso(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function toDateOnly(value: Date | null | undefined) {
	return value ? value.toISOString().slice(0, 10) : ""
}

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoneyString(value: number) {
	return value.toFixed(2)
}

function normalizeReference(value: string | null | undefined) {
	return value?.trim().replace(/\s+/g, " ").toUpperCase() ?? ""
}

function normalizeText(value: string | null | undefined) {
	return value?.trim().replace(/\s+/g, " ") ?? ""
}

function parseDateOnly(value: string) {
	const trimmed = value.trim()
	if (!trimmed) return null

	const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
	if (isoMatch) {
		const year = isoMatch[1]!
		const month = isoMatch[2]!.padStart(2, "0")
		const day = isoMatch[3]!.padStart(2, "0")
		const dateKey = `${year}-${month}-${day}`
		const date = new Date(`${dateKey}T00:00:00Z`)
		return !Number.isNaN(date.getTime()) && toDateOnly(date) === dateKey ? date : null
	}

	const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
	if (slashMatch) {
		const year = slashMatch[3]!
		const month = slashMatch[1]!.padStart(2, "0")
		const day = slashMatch[2]!.padStart(2, "0")
		return parseDateOnly(`${year}-${month}-${day}`)
	}

	const parsed = new Date(trimmed)
	return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseAmount(value: string) {
	const trimmed = value.trim()
	if (!trimmed) return Number.NaN
	const normalized = trimmed.replace(/[₱,\s]/g, "").replace(/^\((.*)\)$/, "-$1")
	const parsed = Number(normalized)
	return Number.isFinite(parsed) ? parsed : Number.NaN
}

function parseCsvRows(csvContent: string) {
	const rows: string[][] = []
	let cell = ""
	let row: string[] = []
	let inQuotes = false

	for (let i = 0; i < csvContent.length; i += 1) {
		const ch = csvContent[i]
		const next = csvContent[i + 1]

		if (ch === '"') {
			if (inQuotes && next === '"') {
				cell += '"'
				i += 1
			} else {
				inQuotes = !inQuotes
			}
			continue
		}
		if (ch === "," && !inQuotes) {
			row.push(cell.trim())
			cell = ""
			continue
		}
		if ((ch === "\n" || ch === "\r") && !inQuotes) {
			if (ch === "\r" && next === "\n") i += 1
			row.push(cell.trim())
			if (row.some(c => c.length > 0)) rows.push(row)
			row = []
			cell = ""
			continue
		}
		cell += ch
	}
	row.push(cell.trim())
	if (row.some(c => c.length > 0)) rows.push(row)
	return rows
}

function resolveColumnIndex(headers: string[], aliases: string[]) {
	const normalized = headers.map(h =>
		h
			.trim()
			.toLowerCase()
			.replace(/[\s_-]+/g, " ")
	)
	return normalized.findIndex(h => aliases.includes(h))
}

function getPeriodWindow(period: string) {
	const match = period.match(/^(\d{4})-(\d{2})$/)
	if (!match) return null
	const year = Number(match[1])
	const month = Number(match[2])
	if (year < 100 || month < 1 || month > 12) return null
	const start = new Date(Date.UTC(year, month - 1, 1))
	const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
	return { start, end }
}

@Injectable()
export class ReconciliationService {
	private readonly db = createDBClient()

	async listSessions(input: ListSessionsInput): Promise<SessionOutput[]> {
		const filters = [
			input.status ? eq(reconciliationSessions.status, input.status) : null,
			input.bankAccountId ? eq(reconciliationSessions.bankAccountId, input.bankAccountId) : null,
		].filter((clause): clause is NonNullable<typeof clause> => clause !== null)

		const rows = filters.length
			? await this.db
					.select()
					.from(reconciliationSessions)
					.where(and(...filters))
					.orderBy(desc(reconciliationSessions.updatedAt), desc(reconciliationSessions.id))
			: await this.db
					.select()
					.from(reconciliationSessions)
					.orderBy(desc(reconciliationSessions.updatedAt), desc(reconciliationSessions.id))

		const sessions = await this.hydrateSessions(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return sessions

		return sessions.filter(s =>
			[s.period, s.bankAccountName, s.bankName ?? "", s.status, s.closedByName ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async createSession(input: CreateSessionInput, actor?: AuditActor): Promise<SessionOutput> {
		const bankAccount = await this.getBankAccount(input.bankAccountId)

		const window = getPeriodWindow(input.period)
		if (!window) {
			throw new BadRequestException("Period must be in YYYY-MM format.")
		}

		const duplicates = await this.db
			.select({ id: reconciliationSessions.id })
			.from(reconciliationSessions)
			.where(
				and(
					eq(reconciliationSessions.bankAccountId, input.bankAccountId),
					eq(reconciliationSessions.period, input.period),
					ne(reconciliationSessions.status, "Closed")
				)
			)
			.limit(1)
		if (duplicates.length > 0) {
			throw new BadRequestException(
				`An open reconciliation session already exists for ${bankAccount.accountName} / ${input.period}.`
			)
		}

		const now = new Date()
		const openingBalance = input.openingBalance ?? bankAccount.openingBalance
		const statementBalance = input.statementBalance ?? bankAccount.currentBalance ?? "0.00"
		const tolerance = input.tolerance ?? "0.05"

		const session = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(reconciliationSessions)
				.values({
					bankAccountId: input.bankAccountId,
					period: input.period,
					openingBalance: toMoneyString(toNumber(openingBalance)),
					statementBalance: toMoneyString(toNumber(statementBalance)),
					bookBalance: "0.00",
					matchedAmount: "0.00",
					unreconciledAmount: "0.00",
					variance: toMoneyString(toNumber(statementBalance) - toNumber(openingBalance)),
					tolerance: toMoneyString(toNumber(tolerance)),
					status: "Open",
					notes: input.notes?.trim() || null,
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!created) {
				throw new BadRequestException("Unable to create reconciliation session.")
			}

			const bookSourceRows = await this.loadBookSourceRows(input.bankAccountId, window)
			if (bookSourceRows.length > 0) {
				await tx.insert(reconciliationItems).values(
					bookSourceRows.map(row => ({
						sessionId: created.id,
						side: "Book" as const,
						sourceModule: row.sourceModule,
						sourceRef: row.sourceRef,
						treasuryTransactionId: row.treasuryTransactionId,
						transactionDate: row.transactionDate,
						amount: row.amount,
						reference: row.reference,
						description: row.description,
						matchStatus: "Unmatched" as const,
						exceptionType: "None" as const,
						createdAt: now,
						updatedAt: now,
					}))
				)
			}

			await this.writeAudit(tx, {
				sessionId: created.id,
				action: "session.create",
				actor,
				payload: {
					bankAccountId: input.bankAccountId,
					period: input.period,
					bookItemsLoaded: bookSourceRows.length,
				},
			})

			return created
		})

		await this.recalculateSessionTotals(session.id)
		return this.getSessionDetail(session.id)
	}

	async importStatement(input: ImportStatementInput, actor?: AuditActor): Promise<SessionOutput> {
		const rows = this.collectStatementRows(input)
		if (rows.length === 0) {
			throw new BadRequestException("The statement import did not produce any usable rows.")
		}
		const hash = createHash("sha256")
			.update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()))
			.digest("hex")

		const now = new Date()
		await this.db.transaction(async tx => {
			const [session] = await tx
				.select()
				.from(reconciliationSessions)
				.where(eq(reconciliationSessions.id, input.sessionId))
				.for("update")
			if (!session) throw new NotFoundException("Reconciliation session not found.")
			this.ensureMutable(session)
			const window = getPeriodWindow(session.period)
			if (
				!window ||
				rows.some(row => {
					const date = parseDateOnly(row.transactionDate)
					return !date || date < window.start || date > window.end || Number(row.amount) === 0
				})
			)
				throw new BadRequestException(
					"All statement rows need a nonzero amount and a date within the reconciliation period."
				)
			const [existing] = await tx
				.select({ id: reconciliationAuditEvents.id })
				.from(reconciliationAuditEvents)
				.where(
					and(
						eq(reconciliationAuditEvents.sessionId, session.id),
						eq(reconciliationAuditEvents.action, "session.import"),
						sql`${reconciliationAuditEvents.payload} ->> 'contentHash' = ${hash}`
					)
				)
				.limit(1)
			if (existing) return
			await tx.insert(reconciliationItems).values(
				rows.map(row => ({
					sessionId: session.id,
					side: "Statement" as const,
					sourceModule: "Bank Statement" as const,
					sourceRef: input.fileName?.trim() || null,
					transactionDate: parseDateOnly(row.transactionDate)!,
					amount: row.amount,
					reference: row.reference,
					description: row.description,
					matchStatus: "Unmatched" as const,
					exceptionType: "None" as const,
					createdAt: now,
					updatedAt: now,
				}))
			)
			await this.writeAudit(tx, {
				sessionId: session.id,
				action: "session.import",
				actor,
				payload: { rowsImported: rows.length, fileName: input.fileName ?? null, contentHash: hash },
			})
		})

		await this.recalculateSessionTotals(input.sessionId)
		return this.getSessionDetail(input.sessionId)
	}

	async autoMatch(input: AutoMatchInput, actor?: AuditActor): Promise<SessionOutput> {
		const session = await this.db.transaction(async tx => {
			const [row] = await tx
				.select()
				.from(reconciliationSessions)
				.where(eq(reconciliationSessions.id, input.sessionId))
				.for("update")
			if (!row) throw new NotFoundException("Reconciliation session not found.")
			this.ensureMutable(row)
			const window = getPeriodWindow(row.period)
			if (!window) throw new BadRequestException("The saved reconciliation period is invalid.")
			const sourceRows = await this.loadBookSourceRows(row.bankAccountId, window, tx)
			const existing = await tx
				.select()
				.from(reconciliationItems)
				.where(and(eq(reconciliationItems.sessionId, row.id), eq(reconciliationItems.side, "Book")))
			const linked = new Set(
				existing.flatMap(item => (item.treasuryTransactionId ? [item.treasuryTransactionId] : []))
			)
			const legacy = existing.filter(item => !item.treasuryTransactionId)
			const now = new Date()
			const additions: (typeof reconciliationItems.$inferInsert)[] = []
			for (const movement of sourceRows) {
				if (linked.has(movement.treasuryTransactionId)) continue
				const legacyIndex = legacy.findIndex(
					item =>
						item.sourceRef === movement.sourceRef &&
						toDateOnly(item.transactionDate) === toDateOnly(movement.transactionDate) &&
						toNumber(item.amount) === toNumber(movement.amount) &&
						item.reference === movement.reference
				)
				if (legacyIndex >= 0) {
					const [item] = legacy.splice(legacyIndex, 1)
					await tx
						.update(reconciliationItems)
						.set({ treasuryTransactionId: movement.treasuryTransactionId, updatedAt: now })
						.where(eq(reconciliationItems.id, item!.id))
				} else {
					additions.push({ ...movement, sessionId: row.id, side: "Book" })
				}
			}
			if (additions.length) {
				await tx.insert(reconciliationItems).values(additions)
				await this.writeAudit(tx, {
					sessionId: row.id,
					action: "session.refresh-book",
					actor,
					payload: { movementsAdded: additions.length },
				})
			}
			return row
		})
		const tolerance = toNumber(session.tolerance)

		const items = await this.db
			.select()
			.from(reconciliationItems)
			.where(eq(reconciliationItems.sessionId, session.id))

		const statementItems = items.filter(
			item => item.side === "Statement" && item.matchStatus === "Unmatched"
		)
		const bookItems = items.filter(item => item.side === "Book" && item.matchStatus === "Unmatched")

		const candidates: RankedMatch[] = []
		for (const statementItem of statementItems) {
			for (const bookItem of bookItems) {
				const ranked = this.rankPair(statementItem, bookItem, tolerance)
				if (ranked) candidates.push(ranked)
			}
		}

		candidates.sort((a, b) => {
			return (
				b.score - a.score ||
				a.amountDelta - b.amountDelta ||
				a.dateDelta - b.dateDelta ||
				a.statementItem.id - b.statementItem.id
			)
		})

		const claimedStatement = new Set<number>()
		const claimedBook = new Set<number>()
		const finalMatches: RankedMatch[] = []
		for (const candidate of candidates) {
			if (claimedStatement.has(candidate.statementItem.id)) continue
			if (claimedBook.has(candidate.bookItem.id)) continue
			claimedStatement.add(candidate.statementItem.id)
			claimedBook.add(candidate.bookItem.id)
			finalMatches.push(candidate)
		}

		const now = new Date()
		if (finalMatches.length > 0) {
			await this.db.transaction(async tx => {
				for (const match of finalMatches) {
					await tx
						.update(reconciliationItems)
						.set({
							matchStatus: "Matched",
							matchedItemId: match.bookItem.id,
							exceptionType: "None",
							updatedAt: now,
						})
						.where(eq(reconciliationItems.id, match.statementItem.id))
					await tx
						.update(reconciliationItems)
						.set({
							matchStatus: "Matched",
							matchedItemId: match.statementItem.id,
							exceptionType: "None",
							updatedAt: now,
						})
						.where(eq(reconciliationItems.id, match.bookItem.id))
				}
				await this.writeAudit(tx, {
					sessionId: session.id,
					action: "session.autoMatch",
					actor,
					payload: { matchesCreated: finalMatches.length },
				})
			})
		} else {
			await this.writeAudit(this.db, {
				sessionId: session.id,
				action: "session.autoMatch",
				actor,
				payload: { matchesCreated: 0 },
			})
		}

		await this.recalculateSessionTotals(session.id)
		return this.getSessionDetail(session.id)
	}

	async manualMatch(input: ManualMatchInput, actor?: AuditActor): Promise<ItemOutput[]> {
		const session = await this.getSessionRow(input.sessionId)
		this.ensureMutable(session)

		const [statementItem, bookItem] = await Promise.all([
			this.getItemRow(input.statementItemId),
			this.getItemRow(input.bookItemId),
		])

		if (statementItem.sessionId !== session.id || bookItem.sessionId !== session.id) {
			throw new BadRequestException("Items must belong to the same session.")
		}
		if (statementItem.side !== "Statement") {
			throw new BadRequestException("statementItemId must reference a Statement-side item.")
		}
		if (bookItem.side !== "Book") {
			throw new BadRequestException("bookItemId must reference a Book-side item.")
		}
		if (statementItem.matchStatus === "Matched" || bookItem.matchStatus === "Matched") {
			throw new BadRequestException(
				"One of the selected items is already matched. Unmatch it before re-matching."
			)
		}
		if (statementItem.matchStatus === "Locked" || bookItem.matchStatus === "Locked") {
			throw new BadRequestException("Locked items cannot be modified.")
		}

		const now = new Date()
		await this.db.transaction(async tx => {
			await tx
				.update(reconciliationItems)
				.set({
					matchStatus: "Matched",
					matchedItemId: bookItem.id,
					exceptionType: "None",
					updatedAt: now,
				})
				.where(eq(reconciliationItems.id, statementItem.id))
			await tx
				.update(reconciliationItems)
				.set({
					matchStatus: "Matched",
					matchedItemId: statementItem.id,
					exceptionType: "None",
					updatedAt: now,
				})
				.where(eq(reconciliationItems.id, bookItem.id))
			await this.writeAudit(tx, {
				sessionId: session.id,
				itemId: statementItem.id,
				action: "item.manualMatch",
				actor,
				payload: {
					statementItemId: statementItem.id,
					bookItemId: bookItem.id,
				},
			})
		})

		await this.recalculateSessionTotals(session.id)
		const updated = await this.db
			.select()
			.from(reconciliationItems)
			.where(inArray(reconciliationItems.id, [statementItem.id, bookItem.id]))
		return this.hydrateItems(updated)
	}

	async unmatch(input: UnmatchInput, actor?: AuditActor): Promise<ItemOutput[]> {
		const item = await this.getItemRow(input.itemId)
		const session = await this.getSessionRow(item.sessionId)
		this.ensureMutable(session)
		if (item.matchStatus === "Locked") {
			throw new BadRequestException("Locked items cannot be unmatched.")
		}
		if (item.matchStatus !== "Matched" || item.matchedItemId === null) {
			throw new BadRequestException("Item is not currently matched.")
		}

		const partnerId = item.matchedItemId
		const now = new Date()
		await this.db.transaction(async tx => {
			await tx
				.update(reconciliationItems)
				.set({
					matchStatus: "Unmatched",
					matchedItemId: null,
					updatedAt: now,
				})
				.where(inArray(reconciliationItems.id, [item.id, partnerId]))
			await this.writeAudit(tx, {
				sessionId: session.id,
				itemId: item.id,
				action: "item.unmatch",
				actor,
				payload: { itemId: item.id, partnerId },
			})
		})

		await this.recalculateSessionTotals(session.id)
		const updated = await this.db
			.select()
			.from(reconciliationItems)
			.where(inArray(reconciliationItems.id, [item.id, partnerId]))
		return this.hydrateItems(updated)
	}

	async resolveException(input: ResolveExceptionInput, actor?: AuditActor): Promise<ItemOutput> {
		const item = await this.getItemRow(input.itemId)
		const session = await this.getSessionRow(item.sessionId)
		this.ensureMutable(session)
		if (item.matchStatus === "Locked") {
			throw new BadRequestException("Locked items cannot be modified.")
		}
		if (item.matchStatus === "Matched") {
			throw new BadRequestException("Unmatch the item before tagging an exception on it.")
		}

		const now = new Date()
		const [updated] = await this.db
			.update(reconciliationItems)
			.set({
				matchStatus: input.exceptionType === "None" ? "Unmatched" : "Excepted",
				exceptionType: input.exceptionType,
				resolutionNotes: input.resolutionNotes.trim(),
				updatedAt: now,
			})
			.where(eq(reconciliationItems.id, item.id))
			.returning()
		if (!updated) {
			throw new NotFoundException(`Reconciliation item #${item.id} not found.`)
		}

		await this.writeAudit(this.db, {
			sessionId: session.id,
			itemId: item.id,
			action: "item.resolveException",
			actor,
			payload: {
				exceptionType: input.exceptionType,
			},
		})

		await this.recalculateSessionTotals(session.id)
		return this.hydrateSingleItem(updated)
	}

	async completeSession(input: CompleteSessionInput, actor?: AuditActor): Promise<SessionOutput> {
		const now = new Date()
		await this.db.transaction(async tx => {
			const [session] = await tx
				.select()
				.from(reconciliationSessions)
				.where(eq(reconciliationSessions.id, input.id))
				.for("update")
			if (!session) throw new NotFoundException("Reconciliation session not found.")
			if (session.status === "Closed") return
			const items = await tx
				.select()
				.from(reconciliationItems)
				.where(eq(reconciliationItems.sessionId, session.id))
				.for("update")
			if (
				!items.some(item => item.side === "Statement") ||
				!items.some(item => item.side === "Book")
			)
				throw new BadRequestException("Import statement and book items before closing the session.")
			const statementMovement = items
				.filter(item => item.side === "Statement")
				.reduce((sum, item) => sum + toNumber(item.amount), 0)
			const statementVariance =
				toNumber(session.statementBalance) - toNumber(session.openingBalance) - statementMovement
			if (Math.abs(statementVariance) > toNumber(session.tolerance) + 0.0001)
				throw new BadRequestException(
					"The imported statement movements do not reconcile to its closing balance."
				)
			const blocking = items.filter(
				item => item.matchStatus === "Unmatched" && item.exceptionType === "None"
			)
			if (blocking.length)
				throw new BadRequestException(
					`Resolve or tag an exception on each unmatched item before closing (${blocking.length} blocking).`
				)
			const totals = this.computeSessionTotals(session, items)
			if (!totals.withinTolerance)
				throw new BadRequestException(
					`Reconciled balance is out of tolerance (variance ${totals.variance}, tolerance ${session.tolerance}).`
				)
			await tx
				.update(reconciliationSessions)
				.set({
					status: "Closed",
					closedAt: now,
					closedById: actor?.id ?? null,
					bookBalance: totals.bookBalance,
					matchedAmount: totals.matchedAmount,
					unreconciledAmount: totals.unreconciledAmount,
					variance: totals.variance,
					updatedAt: now,
				})
				.where(eq(reconciliationSessions.id, session.id))
			await tx
				.update(reconciliationItems)
				.set({ matchStatus: "Locked", lockedAt: now, updatedAt: now })
				.where(
					and(
						eq(reconciliationItems.sessionId, session.id),
						eq(reconciliationItems.matchStatus, "Matched")
					)
				)
			const bankMovementIds = items.flatMap(item =>
				item.matchStatus === "Matched" && item.treasuryTransactionId
					? [item.treasuryTransactionId]
					: []
			)
			if (bankMovementIds.length)
				await tx
					.update(treasuryBankTransactions)
					.set({ isReconciled: true, updatedAt: now })
					.where(
						and(
							eq(treasuryBankTransactions.bankAccountId, session.bankAccountId),
							inArray(treasuryBankTransactions.id, bankMovementIds)
						)
					)
			await this.writeAudit(tx, {
				sessionId: session.id,
				action: "session.close",
				actor,
				payload: {
					matchedAmount: totals.matchedAmount,
					unreconciledAmount: totals.unreconciledAmount,
					variance: totals.variance,
				},
			})
		})

		return this.getSessionDetail(input.id)
	}

	async reopenSession(input: ReopenSessionInput, actor?: AuditActor): Promise<SessionOutput> {
		const now = new Date()
		await this.db.transaction(async tx => {
			const [session] = await tx
				.select()
				.from(reconciliationSessions)
				.where(eq(reconciliationSessions.id, input.id))
				.for("update")
			if (!session) throw new NotFoundException("Reconciliation session not found.")
			if (session.status !== "Closed") return
			await tx
				.update(reconciliationSessions)
				.set({ status: "Open", closedAt: null, closedById: null, updatedAt: now })
				.where(eq(reconciliationSessions.id, session.id))
			const unlocked = await tx
				.update(reconciliationItems)
				.set({ matchStatus: "Matched", lockedAt: null, updatedAt: now })
				.where(
					and(
						eq(reconciliationItems.sessionId, session.id),
						eq(reconciliationItems.matchStatus, "Locked")
					)
				)
				.returning({ treasuryTransactionId: reconciliationItems.treasuryTransactionId })
			const bankMovementIds = unlocked.flatMap(item =>
				item.treasuryTransactionId ? [item.treasuryTransactionId] : []
			)
			if (bankMovementIds.length)
				await tx
					.update(treasuryBankTransactions)
					.set({ isReconciled: false, updatedAt: now })
					.where(
						and(
							eq(treasuryBankTransactions.bankAccountId, session.bankAccountId),
							inArray(treasuryBankTransactions.id, bankMovementIds),
							sql`NOT EXISTS (
							SELECT 1 FROM ${reconciliationItems}
							JOIN ${reconciliationSessions} ON ${reconciliationSessions.id} = ${reconciliationItems.sessionId}
							WHERE ${reconciliationItems.treasuryTransactionId} = ${treasuryBankTransactions.id}
							AND ${reconciliationItems.matchStatus} = 'Locked'
							AND ${reconciliationSessions.status} = 'Closed'
						)`
						)
					)
			await this.writeAudit(tx, {
				sessionId: session.id,
				action: "session.reopen",
				actor,
				payload: null,
			})
		})

		await this.recalculateSessionTotals(input.id)
		return this.getSessionDetail(input.id)
	}

	async exportCsv(input: ExportSessionInput, actor?: AuditActor): Promise<ExportSessionOutput> {
		const session = await this.getSessionDetail(input.id)
		const itemRows = await this.db
			.select()
			.from(reconciliationItems)
			.where(eq(reconciliationItems.sessionId, session.id))
			.orderBy(reconciliationItems.side, reconciliationItems.transactionDate)
		const items = this.hydrateItems(itemRows)

		const header = [
			"side",
			"sourceModule",
			"sourceRef",
			"transactionDate",
			"amount",
			"reference",
			"description",
			"matchStatus",
			"exceptionType",
			"matchedItemId",
			"resolutionNotes",
			"lockedAt",
		]

		const escape = (value: string | number | null | undefined) => {
			if (value === null || value === undefined) return ""
			const str = String(value)
			const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(str) ? `'${str}` : str
			if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`
			return safe
		}

		const summaryLines = [
			`# Bank Account,${escape(session.bankAccountName)}`,
			`# Bank,${escape(session.bankName)}`,
			`# Period,${escape(session.period)}`,
			`# Status,${escape(session.status)}`,
			`# Opening Balance,${escape(Number(session.openingBalance))}`,
			`# Statement Balance,${escape(Number(session.statementBalance))}`,
			`# Book Balance,${escape(Number(session.bookBalance))}`,
			`# Matched Amount,${escape(Number(session.matchedAmount))}`,
			`# Unreconciled Amount,${escape(Number(session.unreconciledAmount))}`,
			`# Variance,${escape(Number(session.variance))}`,
			`# Tolerance,${escape(Number(session.tolerance))}`,
		]

		const itemLines = items.map(item =>
			[
				item.side,
				item.sourceModule,
				item.sourceRef,
				item.transactionDate,
				Number(item.amount),
				item.reference,
				item.description,
				item.matchStatus,
				item.exceptionType,
				item.matchedItemId,
				item.resolutionNotes,
				item.lockedAt,
			]
				.map(escape)
				.join(",")
		)

		const csv = [...summaryLines, header.join(","), ...itemLines].join("\n") + "\n"

		await this.writeAudit(this.db, {
			sessionId: session.id,
			action: "session.export",
			actor,
			payload: { itemCount: items.length, fileName: this.buildExportFileName(session) },
		})

		return {
			fileName: this.buildExportFileName(session),
			contentType: "text/csv" as const,
			content: csv,
		}
	}

	private buildExportFileName(session: { bankAccountName: string; period: string }) {
		const slug = session.bankAccountName
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
		return `reconciliation-${slug}-${session.period}.csv`
	}

	async listAuditEvents(input: ListAuditEventsInput): Promise<AuditEventOutput[]> {
		const rows = await this.db
			.select()
			.from(reconciliationAuditEvents)
			.where(eq(reconciliationAuditEvents.sessionId, input.sessionId))
			.orderBy(desc(reconciliationAuditEvents.createdAt), desc(reconciliationAuditEvents.id))

		return rows.map(row => ({
			id: row.id,
			sessionId: row.sessionId,
			itemId: row.itemId ?? null,
			action: row.action,
			actorId: row.actorId ?? null,
			actorName: row.actorName ?? null,
			payload: (row.payload as Record<string, unknown> | null) ?? null,
			createdAt: toIso(row.createdAt),
		}))
	}

	async listItems(input: ListItemsInput): Promise<ItemOutput[]> {
		const filters = [
			input.sessionId ? eq(reconciliationItems.sessionId, input.sessionId) : null,
			input.side ? eq(reconciliationItems.side, input.side) : null,
			input.matchStatus ? eq(reconciliationItems.matchStatus, input.matchStatus) : null,
		].filter((clause): clause is NonNullable<typeof clause> => clause !== null)

		const rows = filters.length
			? await this.db
					.select()
					.from(reconciliationItems)
					.where(and(...filters))
					.orderBy(desc(reconciliationItems.transactionDate), desc(reconciliationItems.id))
			: await this.db
					.select()
					.from(reconciliationItems)
					.orderBy(desc(reconciliationItems.transactionDate), desc(reconciliationItems.id))

		const items = this.hydrateItems(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return items

		return items.filter(item =>
			[
				item.reference ?? "",
				item.description ?? "",
				item.sourceRef ?? "",
				item.resolutionNotes ?? "",
				item.transactionDate,
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	private ensureMutable(session: SessionRow) {
		if (session.status === "Closed") {
			throw new BadRequestException("Closed sessions are locked. Reopen the session first.")
		}
	}

	private async loadBookSourceRows(
		bankAccountId: number,
		window: { start: Date; end: Date },
		executor: Pick<typeof this.db, "select"> = this.db
	): Promise<
		Array<{
			sourceModule: ItemRow["sourceModule"]
			sourceRef: string | null
			treasuryTransactionId: number
			transactionDate: Date
			amount: string
			reference: string | null
			description: string | null
		}>
	> {
		const treasuryRows = await executor
			.select()
			.from(treasuryBankTransactions)
			.where(
				and(
					eq(treasuryBankTransactions.bankAccountId, bankAccountId),
					gte(treasuryBankTransactions.transactionDate, window.start),
					lte(treasuryBankTransactions.transactionDate, window.end)
				)
			)

		return treasuryRows.map(row => {
			const debit = toNumber(row.debitAmount)
			const credit = toNumber(row.creditAmount)
			const amount = credit >= debit ? credit : -debit
			return {
				sourceModule: this.mapTreasurySource(row.sourceDocumentType),
				sourceRef: row.sourceDocumentNo ?? `TRX-${row.id}`,
				treasuryTransactionId: row.id,
				transactionDate: row.transactionDate,
				amount: toMoneyString(amount),
				reference: row.referenceNo ?? null,
				description: row.description ?? null,
			}
		})
	}

	private mapTreasurySource(sourceDocumentType: string | null): ItemRow["sourceModule"] {
		const normalized = (sourceDocumentType ?? "").toLowerCase()
		if (normalized.includes("ap")) return "AP"
		if (normalized.includes("ar")) return "AR"
		if (normalized.includes("billing")) return "Billing"
		if (normalized.includes("pos")) return "POS Deposit"
		if (normalized.includes("payment")) return "Payments"
		return "Treasury"
	}

	private collectStatementRows(input: ImportStatementInput): StatementRow[] {
		const fromCsv = input.csvContent ? this.parseCsv(input.csvContent) : []
		const fromItems = (input.items ?? []).map<StatementRow>(item => ({
			transactionDate: toDateOnly(parseDateOnly(item.transactionDate)),
			amount: toMoneyString(toNumber(item.amount)),
			reference: item.reference?.trim() || null,
			description: item.description?.trim() || null,
		}))
		return [...fromCsv, ...fromItems]
	}

	private parseCsv(csvContent: string): StatementRow[] {
		const rows = parseCsvRows(csvContent)
		if (rows.length === 0) return []

		const headerRow = rows[0] ?? []
		const headerIndexes = {
			date: resolveColumnIndex(headerRow, [
				"date",
				"transaction date",
				"posting date",
				"value date",
			]),
			description: resolveColumnIndex(headerRow, ["description", "details", "particulars", "memo"]),
			amount: resolveColumnIndex(headerRow, ["amount", "transaction amount", "total amount"]),
			debit: resolveColumnIndex(headerRow, ["debit", "debits", "withdrawal", "outflow"]),
			credit: resolveColumnIndex(headerRow, ["credit", "credits", "deposit", "inflow"]),
			reference: resolveColumnIndex(headerRow, [
				"reference",
				"reference no",
				"ref",
				"check no",
				"document no",
			]),
		}

		const hasHeader =
			headerIndexes.date >= 0 &&
			(headerIndexes.amount >= 0 || (headerIndexes.debit >= 0 && headerIndexes.credit >= 0))

		const dataRows = hasHeader ? rows.slice(1) : rows
		const indexes = hasHeader
			? headerIndexes
			: headerRow.length >= 5
				? { date: 0, description: 1, amount: -1, debit: 2, credit: 3, reference: 4 }
				: { date: 0, description: 1, amount: 2, debit: -1, credit: -1, reference: 3 }

		const result: StatementRow[] = []
		for (const [index, row] of dataRows.entries()) {
			const rawDate = row[indexes.date] ?? ""
			const rawDescription = row[indexes.description] ?? ""
			const rawReference = indexes.reference >= 0 ? (row[indexes.reference] ?? "") : ""
			const amount =
				indexes.amount >= 0
					? parseAmount(row[indexes.amount] ?? "")
					: parseAmount(row[indexes.credit] || "0") - parseAmount(row[indexes.debit] || "0")
			const parsedDate = parseDateOnly(rawDate)
			const description = normalizeText(rawDescription)

			if (!parsedDate || !Number.isFinite(amount) || amount === 0)
				throw new BadRequestException(
					`Check the bank statement date and amount on data row ${index + 1}.`
				)

			result.push({
				transactionDate: toDateOnly(parsedDate),
				amount: toMoneyString(amount),
				reference: rawReference.trim() || null,
				description: description || null,
			})
		}

		return result
	}

	private rankPair(
		statementItem: ItemRow,
		bookItem: ItemRow,
		tolerance: number
	): RankedMatch | null {
		const stmtAmount = toNumber(statementItem.amount)
		const bookAmount = toNumber(bookItem.amount)
		const amountDelta = Math.abs(stmtAmount - bookAmount)
		if (amountDelta > Math.max(tolerance, 0.01)) return null

		const dateDelta = Math.abs(
			(statementItem.transactionDate.getTime() - bookItem.transactionDate.getTime()) / MS_PER_DAY
		)
		if (dateDelta > 5) return null

		const exactReference =
			normalizeReference(statementItem.reference).length > 0 &&
			normalizeReference(statementItem.reference) === normalizeReference(bookItem.reference)
		const fuzzyReference =
			!exactReference &&
			normalizeReference(statementItem.reference).length > 0 &&
			normalizeReference(bookItem.reference).length > 0 &&
			(normalizeReference(statementItem.reference).includes(
				normalizeReference(bookItem.reference)
			) ||
				normalizeReference(bookItem.reference).includes(
					normalizeReference(statementItem.reference)
				))
		const exactDate = dateDelta < 0.5

		let score = 50
		if (amountDelta <= 0.01) score += 25
		else score += Math.max(0, 25 - amountDelta * 5)
		if (exactDate) score += 20
		else if (dateDelta <= 3) score += 10
		if (exactReference) score += 25
		else if (fuzzyReference) score += 10

		return {
			statementItem,
			bookItem,
			score,
			exactReference,
			exactDate,
			amountDelta,
			dateDelta,
		}
	}

	private async hydrateSessions(rows: SessionRow[]): Promise<SessionOutput[]> {
		if (rows.length === 0) return []

		const sessionIds = rows.map(r => r.id)
		const bankAccountIds = Array.from(new Set(rows.map(r => r.bankAccountId)))
		const closedByIds = Array.from(new Set(rows.flatMap(r => (r.closedById ? [r.closedById] : []))))

		const [itemRows, bankRows, userRows] = await Promise.all([
			this.db
				.select()
				.from(reconciliationItems)
				.where(inArray(reconciliationItems.sessionId, sessionIds)),
			bankAccountIds.length > 0
				? this.db
						.select()
						.from(treasuryBankAccounts)
						.where(inArray(treasuryBankAccounts.id, bankAccountIds))
				: Promise.resolve([] as BankAccountRow[]),
			closedByIds.length > 0
				? this.db
						.select({
							id: users.id,
							firstname: users.firstname,
							lastname: users.lastname,
							name: users.name,
						})
						.from(users)
						.where(inArray(users.id, closedByIds))
				: Promise.resolve([]),
		])

		const itemsBySession = new Map<number, ItemRow[]>()
		for (const item of itemRows) {
			const bucket = itemsBySession.get(item.sessionId) ?? []
			bucket.push(item)
			itemsBySession.set(item.sessionId, bucket)
		}
		const bankById = new Map(bankRows.map(b => [b.id, b] as const))
		const nameById = new Map(
			userRows.map(user => {
				const fullName = `${user.firstname?.trim() ?? ""} ${user.lastname?.trim() ?? ""}`.trim()
				return [user.id, fullName || user.name?.trim() || null] as const
			})
		)

		return rows.map(row => {
			const items = itemsBySession.get(row.id) ?? []
			const totals = this.computeSessionTotals(row, items)
			const bank = bankById.get(row.bankAccountId)
			return {
				id: row.id,
				bankAccountId: row.bankAccountId,
				bankAccountName: bank?.accountName ?? `Bank #${row.bankAccountId}`,
				bankName: bank?.bankName ?? null,
				period: row.period,
				openingBalance: row.openingBalance,
				statementBalance: row.statementBalance,
				bookBalance: totals.bookBalance,
				matchedAmount: totals.matchedAmount,
				unreconciledAmount: totals.unreconciledAmount,
				variance: totals.variance,
				tolerance: row.tolerance,
				status: row.status as SessionOutput["status"],
				notes: row.notes ?? null,
				closedAt: toIsoOrNull(row.closedAt),
				closedById: row.closedById ?? null,
				closedByName: row.closedById ? (nameById.get(row.closedById) ?? null) : null,
				totalItems: totals.totalItems,
				statementItems: totals.statementItems,
				bookItems: totals.bookItems,
				matchedItems: totals.matchedItems,
				unmatchedItems: totals.unmatchedItems,
				exceptionItems: totals.exceptionItems,
				lockedItems: totals.lockedItems,
				blockingExceptions: totals.blockingExceptions,
				completionRate: totals.completionRate,
				withinTolerance: totals.withinTolerance,
				exceptionHeavy: totals.exceptionItems >= EXCEPTION_HEAVY_THRESHOLD,
				createdAt: toIso(row.createdAt),
				updatedAt: toIso(row.updatedAt),
			}
		})
	}

	private computeSessionTotals(session: SessionRow, items: ItemRow[]) {
		const statementItems = items.filter(i => i.side === "Statement")
		const bookItems = items.filter(i => i.side === "Book")
		const matchedItems = items.filter(
			i => i.matchStatus === "Matched" || i.matchStatus === "Locked"
		)
		const exceptionItems = items.filter(i => i.matchStatus === "Excepted")
		const lockedItems = items.filter(i => i.matchStatus === "Locked")
		const unmatchedItems = items.filter(i => i.matchStatus === "Unmatched")
		const blockingExceptions = unmatchedItems.filter(i => i.exceptionType === "None").length

		const matchedAmount = matchedItems
			.filter(i => i.side === "Statement")
			.reduce((sum, i) => sum + toNumber(i.amount), 0)
		const unreconciledStatement = statementItems
			.filter(i => i.matchStatus !== "Matched" && i.matchStatus !== "Locked")
			.reduce((sum, i) => sum + toNumber(i.amount), 0)

		const openingBalance = toNumber(session.openingBalance)
		const statementBalance = toNumber(session.statementBalance)
		const bookBalance =
			openingBalance + bookItems.reduce((sum, item) => sum + toNumber(item.amount), 0)
		const variance = statementBalance - bookBalance
		const tolerance = toNumber(session.tolerance)
		const withinTolerance = Math.abs(variance) <= tolerance + 0.0001

		const completionRate =
			items.length === 0
				? 0
				: Number((((matchedItems.length + exceptionItems.length) / items.length) * 100).toFixed(2))

		return {
			totalItems: items.length,
			statementItems: statementItems.length,
			bookItems: bookItems.length,
			matchedItems: matchedItems.length,
			unmatchedItems: unmatchedItems.length,
			exceptionItems: exceptionItems.length,
			lockedItems: lockedItems.length,
			blockingExceptions,
			matchedAmount: toMoneyString(matchedAmount),
			unreconciledAmount: toMoneyString(unreconciledStatement),
			bookBalance: toMoneyString(bookBalance),
			variance: toMoneyString(variance),
			completionRate,
			withinTolerance,
		}
	}

	private async recalculateSessionTotals(sessionId: number) {
		const [sessionRow] = await this.db
			.select()
			.from(reconciliationSessions)
			.where(eq(reconciliationSessions.id, sessionId))
			.limit(1)
		if (!sessionRow) return
		const items = await this.db
			.select()
			.from(reconciliationItems)
			.where(eq(reconciliationItems.sessionId, sessionId))
		const totals = this.computeSessionTotals(sessionRow, items)
		const nextStatus: SessionRow["status"] =
			sessionRow.status === "Closed"
				? "Closed"
				: totals.matchedItems > 0 || totals.exceptionItems > 0
					? "InReview"
					: "Open"

		await this.db
			.update(reconciliationSessions)
			.set({
				bookBalance: totals.bookBalance,
				matchedAmount: totals.matchedAmount,
				unreconciledAmount: totals.unreconciledAmount,
				variance: totals.variance,
				status: nextStatus,
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(reconciliationSessions.id, sessionId),
					eq(reconciliationSessions.status, sessionRow.status)
				)
			)
	}

	private async getSessionDetail(id: number) {
		const row = await this.getSessionRow(id)
		const [hydrated] = await this.hydrateSessions([row])
		if (!hydrated) {
			throw new NotFoundException(`Reconciliation session #${id} not found.`)
		}
		return hydrated
	}

	private async getSessionRow(id: number) {
		const [row] = await this.db
			.select()
			.from(reconciliationSessions)
			.where(eq(reconciliationSessions.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Reconciliation session #${id} not found.`)
		}
		return row
	}

	private async getItemRow(id: number) {
		const [row] = await this.db
			.select()
			.from(reconciliationItems)
			.where(eq(reconciliationItems.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Reconciliation item #${id} not found.`)
		}
		return row
	}

	private async getBankAccount(id: number) {
		const [row] = await this.db
			.select()
			.from(treasuryBankAccounts)
			.where(eq(treasuryBankAccounts.id, id))
			.limit(1)
		if (!row) {
			throw new NotFoundException(`Bank account #${id} not found.`)
		}
		return row
	}

	private hydrateItems(rows: ItemRow[]): ItemOutput[] {
		return rows.map(row => ({
			id: row.id,
			sessionId: row.sessionId,
			side: row.side as ItemOutput["side"],
			sourceModule: row.sourceModule as ItemOutput["sourceModule"],
			sourceRef: row.sourceRef ?? null,
			transactionDate: toDateOnly(row.transactionDate),
			amount: row.amount,
			reference: row.reference ?? null,
			description: row.description ?? null,
			matchStatus: row.matchStatus as ItemOutput["matchStatus"],
			exceptionType: row.exceptionType as ItemOutput["exceptionType"],
			matchedItemId: row.matchedItemId ?? null,
			resolutionNotes: row.resolutionNotes ?? null,
			lockedAt: toIsoOrNull(row.lockedAt),
			isLocked: row.matchStatus === "Locked",
			isResolved:
				row.matchStatus === "Matched" ||
				row.matchStatus === "Locked" ||
				row.matchStatus === "Excepted",
			createdAt: toIso(row.createdAt),
			updatedAt: toIso(row.updatedAt),
		}))
	}

	private hydrateSingleItem(row: ItemRow) {
		const [item] = this.hydrateItems([row])
		if (!item) {
			throw new NotFoundException(`Reconciliation item #${row.id} not found.`)
		}
		return item
	}

	private async writeAudit(
		tx: Pick<typeof this.db, "insert">,
		event: {
			sessionId: number
			itemId?: number | null
			action: string
			actor?: AuditActor
			payload?: Record<string, unknown> | null
		}
	) {
		await tx.insert(reconciliationAuditEvents).values({
			sessionId: event.sessionId,
			itemId: event.itemId ?? null,
			action: event.action,
			actorId: event.actor?.id ?? null,
			actorName: event.actor?.name ?? null,
			payload: event.payload ?? null,
			createdAt: new Date(),
		})
	}
}

type AuditActor = { id?: string | null; name?: string | null }
