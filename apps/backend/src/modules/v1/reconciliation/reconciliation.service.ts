import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	reconciliationItems,
	reconciliationSessions,
	treasuryBankTransactions,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ReconciliationSessionOutput = V1Outputs["reconciliationSessions"]["list"][number]
type ReconciliationItemOutput = V1Outputs["reconciliationItems"]["list"][number]

type ReconciliationSessionListInput = NonNullable<V1Inputs["reconciliationSessions"]["list"]>
type ReconciliationSessionCreateInput = V1Inputs["reconciliationSessions"]["create"]
type ReconciliationSessionCompleteInput = V1Inputs["reconciliationSessions"]["complete"]
type ReconciliationItemListInput = NonNullable<V1Inputs["reconciliationItems"]["list"]>
type ReconciliationItemUpdateInput = V1Inputs["reconciliationItems"]["updateMatchStatus"]

type ReconciliationSessionRow = typeof reconciliationSessions.$inferSelect
type ReconciliationItemRow = typeof reconciliationItems.$inferSelect
type TreasuryTransactionRow = typeof treasuryBankTransactions.$inferSelect

type ImportedReconciliationRow = {
	transactionDate: string
	amount: string
	externalRef: string | null
	description: string | null
	sourceEntryMode: "csv" | "manual"
	sourceFileName?: string | null
}

type DateWindow = {
	start: Date
	end: Date
}

type MatchingCandidate = {
	source: NonNullable<ReconciliationItemOutput["internalSource"]>
	internalRef: string
	normalizedRef: string
	transactionDate: string | null
	amount: number
	description: string
	tieBreaker: number
}

type RankedCandidate = {
	candidate: MatchingCandidate
	status: ReconciliationItemOutput["matchStatus"]
	confidence: ReconciliationItemOutput["confidence"] | null
	confidenceScore: number | null
	matchReason: string | null
	score: number
	exactReference: boolean
	exactDate: boolean
	nearDate: boolean
	preferredSource: boolean
}

type ReconciliationItemMetadata = {
	note?: string | null
	sourceEntryMode?: "csv" | "manual"
	sourceFileName?: string | null
	description?: string | null
	transactionDate?: string | null
	confidence?: ReconciliationItemOutput["confidence"] | null
	confidenceScore?: number | null
	internalSource?: ReconciliationItemOutput["internalSource"] | null
	internalDate?: string | null
	matchReason?: string | null
}

const CASH_ACCOUNT_KEYWORDS = ["cash", "bank"]
const RESOLVED_MATCH_STATUSES = new Set<ReconciliationItemOutput["matchStatus"]>([
	"Matched",
	"Flagged",
])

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

function normalizeReference(reference?: string | null) {
	return reference?.trim().replace(/\s+/g, " ").toUpperCase() || ""
}

function normalizeText(value?: string | null) {
	return value?.trim().replace(/\s+/g, " ") || ""
}

function roundMoney(value: number) {
	return value.toFixed(2)
}

function addDays(date: Date, days: number) {
	return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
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

function buildDateWindow(rows: ImportedReconciliationRow[]): DateWindow | null {
	const timestamps = rows
		.map(row => new Date(row.transactionDate).getTime())
		.filter(timestamp => Number.isFinite(timestamp))
	if (timestamps.length === 0) return null

	return {
		start: addDays(new Date(Math.min(...timestamps)), -3),
		end: addDays(new Date(Math.max(...timestamps)), 3),
	}
}

function getAbsoluteDayDifference(left: string | null, right: string | null) {
	if (!left || !right) return Number.POSITIVE_INFINITY
	const leftDate = new Date(left)
	const rightDate = new Date(right)
	if (Number.isNaN(leftDate.getTime()) || Number.isNaN(rightDate.getTime())) {
		return Number.POSITIVE_INFINITY
	}
	return Math.abs(leftDate.getTime() - rightDate.getTime()) / (24 * 60 * 60 * 1000)
}

function parseResolutionMetadata(value?: string | null): ReconciliationItemMetadata {
	if (!value) return {}

	try {
		const parsed = JSON.parse(value) as Record<string, unknown>
		if (!parsed || Array.isArray(parsed)) {
			return { note: value }
		}

		return {
			note: typeof parsed.note === "string" ? parsed.note : null,
			sourceEntryMode:
				parsed.sourceEntryMode === "csv" || parsed.sourceEntryMode === "manual"
					? parsed.sourceEntryMode
					: undefined,
			sourceFileName: typeof parsed.sourceFileName === "string" ? parsed.sourceFileName : null,
			description: typeof parsed.description === "string" ? parsed.description : null,
			transactionDate: typeof parsed.transactionDate === "string" ? parsed.transactionDate : null,
			confidence:
				parsed.confidence === "High" ||
				parsed.confidence === "Medium" ||
				parsed.confidence === "Low"
					? parsed.confidence
					: null,
			confidenceScore:
				typeof parsed.confidenceScore === "number" && Number.isFinite(parsed.confidenceScore)
					? parsed.confidenceScore
					: null,
			internalSource:
				parsed.internalSource === "GL" ||
				parsed.internalSource === "Treasury" ||
				parsed.internalSource === "Manual"
					? parsed.internalSource
					: null,
			internalDate: typeof parsed.internalDate === "string" ? parsed.internalDate : null,
			matchReason: typeof parsed.matchReason === "string" ? parsed.matchReason : null,
		}
	} catch {
		return { note: value }
	}
}

function stringifyResolutionMetadata(metadata: ReconciliationItemMetadata) {
	const normalized: Record<string, unknown> = {}

	if (metadata.note?.trim()) normalized.note = metadata.note.trim()
	if (metadata.sourceEntryMode) normalized.sourceEntryMode = metadata.sourceEntryMode
	if (metadata.sourceFileName?.trim()) normalized.sourceFileName = metadata.sourceFileName.trim()
	if (metadata.description?.trim()) normalized.description = normalizeText(metadata.description)
	if (metadata.transactionDate) normalized.transactionDate = metadata.transactionDate
	if (metadata.confidence) normalized.confidence = metadata.confidence
	if (typeof metadata.confidenceScore === "number") {
		normalized.confidenceScore = metadata.confidenceScore
	}
	if (metadata.internalSource) normalized.internalSource = metadata.internalSource
	if (metadata.internalDate) normalized.internalDate = metadata.internalDate
	if (metadata.matchReason?.trim()) normalized.matchReason = metadata.matchReason.trim()

	return Object.keys(normalized).length > 0 ? JSON.stringify(normalized) : null
}

@Injectable()
export class ReconciliationService {
	private readonly db = createDBClient()

	async listSessions(
		input: ReconciliationSessionListInput
	): Promise<ReconciliationSessionOutput[]> {
		const rows = input.status
			? await this.db
					.select()
					.from(reconciliationSessions)
					.where(eq(reconciliationSessions.status, input.status))
					.orderBy(desc(reconciliationSessions.updatedAt), desc(reconciliationSessions.id))
			: await this.db
					.select()
					.from(reconciliationSessions)
					.orderBy(desc(reconciliationSessions.updatedAt), desc(reconciliationSessions.id))

		const sessions = await this.hydrateSessions(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return sessions

		return sessions.filter(session =>
			[session.period, session.dataSource, session.status, session.completedByName ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async createSession(
		input: ReconciliationSessionCreateInput
	): Promise<ReconciliationSessionOutput> {
		const importedRows = this.collectImportedRows(input)
		if (importedRows.length === 0) {
			throw new BadRequestException("The reconciliation import did not produce any usable rows.")
		}

		const candidates = await this.loadMatchingCandidates(buildDateWindow(importedRows))
		const now = new Date()

		const createdSession = await this.db.transaction(async tx => {
			const [session] = await tx
				.insert(reconciliationSessions)
				.values({
					period: input.period.trim(),
					dataSource: input.dataSource,
					importDate: now,
					status: "InProgress",
					createdAt: now,
					updatedAt: now,
				})
				.returning()

			if (!session) {
				throw new BadRequestException("Failed to create reconciliation session.")
			}

			await tx.insert(reconciliationItems).values(
				importedRows.map(row => {
					const match = this.findBestCandidate(row, candidates, input.dataSource)
					return {
						sessionId: session.id,
						internalRef: match.internalRef,
						externalRef: row.externalRef,
						amount: row.amount,
						matchStatus: match.status,
						resolutionNotes: stringifyResolutionMetadata({
							note: null,
							sourceEntryMode: row.sourceEntryMode,
							sourceFileName: row.sourceFileName ?? null,
							description: row.description,
							transactionDate: row.transactionDate,
							confidence: match.confidence,
							confidenceScore: match.confidenceScore,
							internalSource: match.internalSource,
							internalDate: match.internalDate,
							matchReason: match.matchReason,
						}),
						createdAt: now,
						updatedAt: now,
					}
				})
			)

			return session
		})

		return this.hydrateSingleSession(createdSession)
	}

	async completeSession(
		input: ReconciliationSessionCompleteInput
	): Promise<ReconciliationSessionOutput> {
		const existing = await this.getSessionRow(input.id)
		if (existing.status === "Completed") {
			return this.hydrateSingleSession(existing)
		}

		const itemRows = await this.db
			.select({ matchStatus: reconciliationItems.matchStatus })
			.from(reconciliationItems)
			.where(eq(reconciliationItems.sessionId, input.id))

		if (itemRows.length === 0) {
			throw new BadRequestException(
				"Import or add reconciliation items before completing the session."
			)
		}

		const unresolvedCount = itemRows.filter(
			item =>
				!RESOLVED_MATCH_STATUSES.has(item.matchStatus as ReconciliationItemOutput["matchStatus"])
		).length
		if (unresolvedCount > 0) {
			throw new BadRequestException(
				"Resolve or flag every reconciliation item before completing the session."
			)
		}

		const [updated] = await this.db
			.update(reconciliationSessions)
			.set({
				status: "Completed",
				completedById: input.completedById ?? existing.completedById,
				updatedAt: new Date(),
			})
			.where(eq(reconciliationSessions.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Reconciliation session #${input.id} not found.`)
		}

		return this.hydrateSingleSession(updated)
	}

	async listItems(input: ReconciliationItemListInput): Promise<ReconciliationItemOutput[]> {
		const rows = input.sessionId
			? input.matchStatus
				? await this.db
						.select()
						.from(reconciliationItems)
						.where(
							and(
								eq(reconciliationItems.sessionId, input.sessionId),
								eq(reconciliationItems.matchStatus, input.matchStatus)
							)
						)
						.orderBy(desc(reconciliationItems.updatedAt), desc(reconciliationItems.id))
				: await this.db
						.select()
						.from(reconciliationItems)
						.where(eq(reconciliationItems.sessionId, input.sessionId))
						.orderBy(desc(reconciliationItems.updatedAt), desc(reconciliationItems.id))
			: input.matchStatus
				? await this.db
						.select()
						.from(reconciliationItems)
						.where(eq(reconciliationItems.matchStatus, input.matchStatus))
						.orderBy(desc(reconciliationItems.updatedAt), desc(reconciliationItems.id))
				: await this.db
						.select()
						.from(reconciliationItems)
						.orderBy(desc(reconciliationItems.updatedAt), desc(reconciliationItems.id))

		const items = await this.hydrateItems(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return items

		return items.filter(item =>
			[
				item.externalRef ?? "",
				item.internalRef ?? "",
				item.description ?? "",
				item.resolutionNotes ?? "",
				item.transactionDate ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async updateItemMatchStatus(
		input: ReconciliationItemUpdateInput
	): Promise<ReconciliationItemOutput> {
		const existing = await this.getItemRow(input.id)
		const existingMetadata = parseResolutionMetadata(existing.resolutionNotes)
		const nextInternalRef = input.internalRef?.trim() || existing.internalRef || null
		const nextNote = input.resolutionNotes?.trim() ?? existingMetadata.note ?? null

		if (input.matchStatus === "Matched" && !nextInternalRef) {
			throw new BadRequestException(
				"Provide the internal record reference when marking an item as matched."
			)
		}

		if (input.matchStatus === "Flagged" && !nextNote) {
			throw new BadRequestException(
				"Capture a follow-up note or GL adjustment note before flagging an item."
			)
		}

		const nextMetadata: ReconciliationItemMetadata = {
			note: nextNote,
			sourceEntryMode: existingMetadata.sourceEntryMode,
			sourceFileName: existingMetadata.sourceFileName,
			description: existingMetadata.description,
			transactionDate: existingMetadata.transactionDate,
			confidence:
				input.confidence ??
				(input.matchStatus === "Matched"
					? (existingMetadata.confidence ?? "Medium")
					: input.matchStatus === "Flagged"
						? (existingMetadata.confidence ?? "Low")
						: (existingMetadata.confidence ?? null)),
			confidenceScore:
				input.matchStatus === "Matched"
					? (existingMetadata.confidenceScore ?? 72)
					: input.matchStatus === "Flagged"
						? (existingMetadata.confidenceScore ?? 40)
						: (existingMetadata.confidenceScore ?? null),
			internalSource:
				input.internalSource ??
				existingMetadata.internalSource ??
				(input.matchStatus === "Matched" && input.internalRef ? "Manual" : null),
			internalDate: input.internalDate ?? existingMetadata.internalDate ?? null,
			matchReason:
				input.matchStatus === "Matched"
					? "Manual reconciliation confirmation"
					: input.matchStatus === "Flagged"
						? "Flagged for follow-up or GL adjustment"
						: (existingMetadata.matchReason ?? null),
		}

		const [updated] = await this.db
			.update(reconciliationItems)
			.set({
				internalRef: nextInternalRef,
				matchStatus: input.matchStatus,
				resolutionNotes: stringifyResolutionMetadata(nextMetadata),
				updatedAt: new Date(),
			})
			.where(eq(reconciliationItems.id, input.id))
			.returning()

		if (!updated) {
			throw new NotFoundException(`Reconciliation item #${input.id} not found.`)
		}

		return this.hydrateSingleItem(updated)
	}

	private collectImportedRows(
		input: ReconciliationSessionCreateInput
	): ImportedReconciliationRow[] {
		const csvRows = input.csvContent ? this.parseImportedCsv(input.csvContent, input.fileName) : []
		const manualRows = (input.manualItems ?? []).map(item => ({
			transactionDate: item.transactionDate,
			amount: roundMoney(toNumber(item.amount)),
			externalRef: item.externalRef?.trim() || null,
			description: item.description?.trim() || null,
			sourceEntryMode: "manual" as const,
			sourceFileName: null,
		}))

		return [...csvRows, ...manualRows]
	}

	private async loadMatchingCandidates(
		dateWindow: DateWindow | null
	): Promise<MatchingCandidate[]> {
		const treasuryRows = dateWindow
			? await this.db
					.select({
						id: treasuryBankTransactions.id,
						transactionDate: treasuryBankTransactions.transactionDate,
						description: treasuryBankTransactions.description,
						debitAmount: treasuryBankTransactions.debitAmount,
						creditAmount: treasuryBankTransactions.creditAmount,
						referenceNo: treasuryBankTransactions.referenceNo,
					})
					.from(treasuryBankTransactions)
					.where(
						and(
							gte(treasuryBankTransactions.transactionDate, dateWindow.start),
							lte(treasuryBankTransactions.transactionDate, dateWindow.end)
						)
					)
			: await this.db
					.select({
						id: treasuryBankTransactions.id,
						transactionDate: treasuryBankTransactions.transactionDate,
						description: treasuryBankTransactions.description,
						debitAmount: treasuryBankTransactions.debitAmount,
						creditAmount: treasuryBankTransactions.creditAmount,
						referenceNo: treasuryBankTransactions.referenceNo,
					})
					.from(treasuryBankTransactions)

		const glEntryRows = dateWindow
			? await this.db
					.select({
						id: glJournalEntries.id,
						entryDate: glJournalEntries.entryDate,
						description: glJournalEntries.description,
						referenceNo: glJournalEntries.referenceNo,
					})
					.from(glJournalEntries)
					.where(
						and(
							gte(glJournalEntries.entryDate, dateWindow.start),
							lte(glJournalEntries.entryDate, dateWindow.end)
						)
					)
			: await this.db
					.select({
						id: glJournalEntries.id,
						entryDate: glJournalEntries.entryDate,
						description: glJournalEntries.description,
						referenceNo: glJournalEntries.referenceNo,
					})
					.from(glJournalEntries)

		const glEntryIds = glEntryRows.map(entry => entry.id)
		const glLineRows =
			glEntryIds.length > 0
				? await this.db
						.select({
							entryId: glJournalEntryLines.entryId,
							lineNo: glJournalEntryLines.lineNo,
							debitAmount: glJournalEntryLines.debitAmount,
							creditAmount: glJournalEntryLines.creditAmount,
							accountCode: financeChartAccounts.accountCode,
							title: financeChartAccounts.title,
							classification: financeChartAccounts.classification,
						})
						.from(glJournalEntryLines)
						.leftJoin(
							financeChartAccounts,
							eq(glJournalEntryLines.accountId, financeChartAccounts.id)
						)
						.where(inArray(glJournalEntryLines.entryId, glEntryIds))
				: []

		const treasuryCandidates: MatchingCandidate[] = treasuryRows.map(row => ({
			source: "Treasury",
			internalRef: row.referenceNo?.trim() || `TRX-${row.id}`,
			normalizedRef: normalizeReference(row.referenceNo),
			transactionDate: toDateOnly(row.transactionDate),
			amount: Math.max(toNumber(row.debitAmount), toNumber(row.creditAmount)),
			description: row.description,
			tieBreaker: row.id,
		}))

		const glLinesByEntryId = new Map<
			number,
			Array<{
				lineNo: number
				debitAmount: string | null
				creditAmount: string | null
				accountCode: string | null
				title: string | null
				classification: string | null
			}>
		>()
		for (const line of glLineRows) {
			const bucket = glLinesByEntryId.get(line.entryId) ?? []
			bucket.push({
				lineNo: line.lineNo,
				debitAmount: line.debitAmount,
				creditAmount: line.creditAmount,
				accountCode: line.accountCode,
				title: line.title,
				classification: line.classification,
			})
			glLinesByEntryId.set(line.entryId, bucket)
		}

		const glCandidates: MatchingCandidate[] = glEntryRows.reduce<MatchingCandidate[]>(
			(candidates, entry) => {
				const lines = glLinesByEntryId.get(entry.id) ?? []
				const amount = this.resolveGlCandidateAmount(lines)
				if (amount <= 0) {
					return candidates
				}

				candidates.push({
					source: "GL",
					internalRef: entry.referenceNo?.trim() || `JE-${entry.id}`,
					normalizedRef: normalizeReference(entry.referenceNo),
					transactionDate: toDateOnly(entry.entryDate),
					amount,
					description: entry.description,
					tieBreaker: entry.id,
				})

				return candidates
			},
			[]
		)

		return [...treasuryCandidates, ...glCandidates]
	}

	private resolveGlCandidateAmount(
		lines: Array<{
			lineNo: number
			debitAmount: string | null
			creditAmount: string | null
			accountCode: string | null
			title: string | null
			classification: string | null
		}>
	) {
		const rankedLines = lines
			.map(line => {
				const amount = Math.max(toNumber(line.debitAmount), toNumber(line.creditAmount))
				const haystack = `${line.accountCode ?? ""} ${line.title ?? ""}`.toLowerCase()
				const score = CASH_ACCOUNT_KEYWORDS.some(keyword => haystack.includes(keyword))
					? 3
					: line.classification?.toLowerCase() === "asset"
						? 2
						: 1
				return { amount, score, lineNo: line.lineNo }
			})
			.filter(line => line.amount > 0)
			.sort((left, right) => right.score - left.score || left.lineNo - right.lineNo)

		if (rankedLines[0]) {
			return rankedLines[0].amount
		}

		const totalDebit = lines.reduce((sum, line) => sum + toNumber(line.debitAmount), 0)
		const totalCredit = lines.reduce((sum, line) => sum + toNumber(line.creditAmount), 0)
		return Math.max(totalDebit, totalCredit)
	}

	private findBestCandidate(
		row: ImportedReconciliationRow,
		candidates: MatchingCandidate[],
		dataSource: ReconciliationSessionOutput["dataSource"]
	) {
		const preferredSource = this.getPreferredSource(dataSource)
		const rankedCandidates = candidates
			.map(candidate => this.rankCandidate(row, candidate, preferredSource))
			.filter((candidate): candidate is RankedCandidate => candidate !== null)
			.sort((left, right) => {
				return (
					right.score - left.score ||
					Number(right.exactReference) - Number(left.exactReference) ||
					Number(right.exactDate) - Number(left.exactDate) ||
					Number(right.nearDate) - Number(left.nearDate) ||
					Number(right.preferredSource) - Number(left.preferredSource) ||
					left.candidate.tieBreaker - right.candidate.tieBreaker
				)
			})

		const bestCandidate = rankedCandidates[0]
		if (!bestCandidate || bestCandidate.status === "Unmatched") {
			return {
				status: "Unmatched" as const,
				internalRef: null,
				confidence: null,
				confidenceScore: null,
				internalSource: null,
				internalDate: null,
				matchReason: null,
			}
		}

		return {
			status: bestCandidate.status,
			internalRef: bestCandidate.candidate.internalRef,
			confidence: bestCandidate.confidence,
			confidenceScore: bestCandidate.confidenceScore,
			internalSource: bestCandidate.candidate.source,
			internalDate: bestCandidate.candidate.transactionDate,
			matchReason: bestCandidate.matchReason,
		}
	}

	private rankCandidate(
		row: ImportedReconciliationRow,
		candidate: MatchingCandidate,
		preferredSource: ReconciliationItemOutput["internalSource"] | null
	): RankedCandidate | null {
		const importedAmount = toNumber(row.amount)
		if (Math.abs(candidate.amount - importedAmount) > 0.01) return null

		const normalizedExternalRef = normalizeReference(row.externalRef)
		const exactReference =
			normalizedExternalRef.length > 0 && normalizedExternalRef === candidate.normalizedRef
		const fuzzyReference =
			!exactReference &&
			normalizedExternalRef.length > 0 &&
			candidate.normalizedRef.length > 0 &&
			(candidate.normalizedRef.includes(normalizedExternalRef) ||
				normalizedExternalRef.includes(candidate.normalizedRef))
		const exactDate = row.transactionDate === candidate.transactionDate
		const nearDate =
			!exactDate && getAbsoluteDayDifference(row.transactionDate, candidate.transactionDate) <= 3
		const prefersSource = preferredSource !== null && candidate.source === preferredSource

		let score = 55
		if (exactDate) {
			score += 25
		} else if (nearDate) {
			score += 10
		}
		if (exactReference) {
			score += 20
		} else if (fuzzyReference) {
			score += 10
		}
		if (prefersSource) {
			score += 2
		}

		const status: ReconciliationItemOutput["matchStatus"] =
			exactDate && exactReference
				? "Matched"
				: exactDate || exactReference || fuzzyReference || nearDate
					? "Partial"
					: "Unmatched"
		const confidence: ReconciliationItemOutput["confidence"] | null =
			status === "Matched"
				? score >= 95
					? "High"
					: "Medium"
				: status === "Partial"
					? score >= 80
						? "Medium"
						: "Low"
					: null
		const reasons = [
			"Exact amount",
			exactDate ? "exact date" : nearDate ? "near date" : null,
			exactReference ? "exact reference" : fuzzyReference ? "similar reference" : null,
			prefersSource ? `preferred ${candidate.source.toLowerCase()} source` : null,
		].filter((reason): reason is string => Boolean(reason))

		return {
			candidate,
			status,
			confidence,
			confidenceScore: confidence ? Math.min(score, 100) : null,
			matchReason: reasons.length > 0 ? reasons.join(", ") : null,
			score,
			exactReference,
			exactDate,
			nearDate,
			preferredSource: prefersSource,
		}
	}

	private getPreferredSource(dataSource: ReconciliationSessionOutput["dataSource"]) {
		if (dataSource === "Bank Statement" || dataSource === "Treasury Data") {
			return "Treasury" satisfies NonNullable<ReconciliationItemOutput["internalSource"]>
		}
		if (dataSource === "GL Extract") {
			return "GL" satisfies NonNullable<ReconciliationItemOutput["internalSource"]>
		}
		return null
	}

	private async hydrateSessions(rows: ReconciliationSessionRow[]) {
		if (rows.length === 0) return []

		const sessionIds = rows.map(row => row.id)
		const [itemRows, userRows] = await Promise.all([
			this.db
				.select({
					sessionId: reconciliationItems.sessionId,
					matchStatus: reconciliationItems.matchStatus,
				})
				.from(reconciliationItems)
				.where(inArray(reconciliationItems.sessionId, sessionIds)),
			rows.some(row => Boolean(row.completedById))
				? this.db
						.select({
							id: users.id,
							firstname: users.firstname,
							lastname: users.lastname,
						})
						.from(users)
						.where(
							inArray(
								users.id,
								rows.flatMap(row => (row.completedById ? [row.completedById] : []))
							)
						)
				: Promise.resolve([]),
		])

		const summaryBySessionId = new Map<
			number,
			{
				totalItems: number
				matchedItems: number
				partialItems: number
				unmatchedItems: number
				flaggedItems: number
				resolvedItems: number
			}
		>()
		for (const item of itemRows) {
			const summary = summaryBySessionId.get(item.sessionId) ?? {
				totalItems: 0,
				matchedItems: 0,
				partialItems: 0,
				unmatchedItems: 0,
				flaggedItems: 0,
				resolvedItems: 0,
			}
			summary.totalItems += 1
			if (item.matchStatus === "Matched") summary.matchedItems += 1
			if (item.matchStatus === "Partial") summary.partialItems += 1
			if (item.matchStatus === "Unmatched") summary.unmatchedItems += 1
			if (item.matchStatus === "Flagged") summary.flaggedItems += 1
			if (
				RESOLVED_MATCH_STATUSES.has(item.matchStatus as ReconciliationItemOutput["matchStatus"])
			) {
				summary.resolvedItems += 1
			}
			summaryBySessionId.set(item.sessionId, summary)
		}

		const userNameById = new Map(
			userRows.map(user => [user.id, `${user.firstname} ${user.lastname}`.trim()] as const)
		)

		return rows.map(row => {
			const summary = summaryBySessionId.get(row.id) ?? {
				totalItems: 0,
				matchedItems: 0,
				partialItems: 0,
				unmatchedItems: 0,
				flaggedItems: 0,
				resolvedItems: 0,
			}
			const completionRate =
				summary.totalItems > 0
					? Number(((summary.resolvedItems / summary.totalItems) * 100).toFixed(2))
					: 0

			return {
				id: row.id,
				period: row.period,
				dataSource: row.dataSource as ReconciliationSessionOutput["dataSource"],
				importDate: toTimestamp(row.importDate),
				status: row.status as ReconciliationSessionOutput["status"],
				completedById: row.completedById ?? null,
				completedByName: row.completedById ? (userNameById.get(row.completedById) ?? null) : null,
				totalItems: summary.totalItems,
				matchedItems: summary.matchedItems,
				partialItems: summary.partialItems,
				unmatchedItems: summary.unmatchedItems,
				flaggedItems: summary.flaggedItems,
				resolvedItems: summary.resolvedItems,
				completionRate,
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
			}
		})
	}

	private async hydrateSingleSession(row: ReconciliationSessionRow) {
		const [session] = await this.hydrateSessions([row])
		if (!session) {
			throw new NotFoundException(`Reconciliation session #${row.id} not found.`)
		}
		return session
	}

	private async hydrateItems(rows: ReconciliationItemRow[]) {
		return rows.map(row => {
			const metadata = parseResolutionMetadata(row.resolutionNotes)
			const matchStatus = row.matchStatus as ReconciliationItemOutput["matchStatus"]
			return {
				id: row.id,
				sessionId: row.sessionId,
				internalRef: row.internalRef ?? null,
				externalRef: row.externalRef ?? null,
				amount: toNumericString(row.amount),
				matchStatus,
				resolutionNotes: metadata.note ?? null,
				transactionDate: metadata.transactionDate ?? null,
				description: metadata.description ?? null,
				confidence: metadata.confidence ?? null,
				confidenceScore: metadata.confidenceScore ?? null,
				internalSource: metadata.internalSource ?? null,
				internalDate: metadata.internalDate ?? null,
				isResolved: RESOLVED_MATCH_STATUSES.has(matchStatus),
				createdAt: toTimestamp(row.createdAt),
				updatedAt: toTimestamp(row.updatedAt),
			}
		})
	}

	private async hydrateSingleItem(row: ReconciliationItemRow) {
		const [item] = await this.hydrateItems([row])
		if (!item) {
			throw new NotFoundException(`Reconciliation item #${row.id} not found.`)
		}
		return item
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

	private parseImportedCsv(csvContent: string, fileName?: string) {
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
			amount: resolveColumnIndex(firstRow, ["amount", "transaction amount", "total amount"]),
			debit: resolveColumnIndex(firstRow, ["debit", "debits", "withdrawal", "outflow"]),
			credit: resolveColumnIndex(firstRow, ["credit", "credits", "deposit", "inflow"]),
			reference: resolveColumnIndex(firstRow, [
				"reference",
				"reference no",
				"reference_no",
				"ref",
				"check no",
				"document no",
			]),
		}

		const hasHeader =
			headerIndexes.date >= 0 &&
			headerIndexes.description >= 0 &&
			(headerIndexes.amount >= 0 || (headerIndexes.debit >= 0 && headerIndexes.credit >= 0))

		const rows = hasHeader ? csvRows.slice(1) : csvRows
		const indexes = hasHeader
			? headerIndexes
			: firstRow.length >= 5
				? { date: 0, description: 1, amount: -1, debit: 2, credit: 3, reference: 4 }
				: { date: 0, description: 1, amount: 2, debit: -1, credit: -1, reference: 3 }

		const importedRows: ImportedReconciliationRow[] = []
		for (const row of rows) {
			const rawDate = row[indexes.date] ?? ""
			const rawDescription = row[indexes.description] ?? ""
			const rawReference = indexes.reference >= 0 ? (row[indexes.reference] ?? "") : ""
			const amount =
				indexes.amount >= 0
					? parseAmount(row[indexes.amount] ?? "")
					: Math.max(parseAmount(row[indexes.debit] ?? ""), parseAmount(row[indexes.credit] ?? ""))
			const transactionDate = normalizeDateString(rawDate)
			const description = normalizeText(rawDescription)

			if (!transactionDate || description.length === 0 || !Number.isFinite(amount) || amount <= 0) {
				continue
			}

			importedRows.push({
				transactionDate,
				amount: roundMoney(Math.abs(amount)),
				externalRef: rawReference.trim() || null,
				description,
				sourceEntryMode: "csv",
				sourceFileName: fileName?.trim() || null,
			})
		}

		return importedRows
	}
}
