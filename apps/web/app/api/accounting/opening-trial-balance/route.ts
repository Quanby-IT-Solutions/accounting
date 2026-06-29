import { NextResponse } from "next/server"
import { eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
} from "@repo/db/schema"

import { getSession } from "@/services/better-auth/auth-server"

type OpeningBalanceInput = {
	accountCode?: unknown
	accountName?: unknown
	debit?: unknown
	credit?: unknown
	notes?: unknown
}

const OPENING_ENTRY_REFERENCE = "JE-2026-0000"
const OPENING_ENTRY_DATE = new Date("2026-01-01T00:00:00+08:00")

const ACCOUNT_CODE_FALLBACKS: Record<string, string[]> = {
	"1010": ["1010"],
	"1120": ["1120", "1210", "1100"],
	"3010": ["3010", "3000"],
}

function parseMoney(value: unknown) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function normalizeRows(rows: OpeningBalanceInput[]) {
	return rows
		.map(row => {
			const accountCode = String(row.accountCode ?? "").trim()
			const accountName = String(row.accountName ?? "").trim()
			const debit = parseMoney(row.debit)
			const credit = parseMoney(row.credit)
			const notes = String(row.notes ?? "").trim()

			return { accountCode, accountName, debit, credit, notes }
		})
		.filter(row => row.accountCode && (row.debit > 0 || row.credit > 0))
}

function getAccountCandidates(accountCode: string) {
	return ACCOUNT_CODE_FALLBACKS[accountCode] ?? [accountCode]
}

export async function POST(request: Request) {
	const session = await getSession()

	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const payload = (await request.json().catch(() => null)) as { rows?: OpeningBalanceInput[] } | null
	const normalizedRows = normalizeRows(Array.isArray(payload?.rows) ? payload.rows : [])
	const totalDebit = normalizedRows.reduce((total, row) => total + row.debit, 0)
	const totalCredit = normalizedRows.reduce((total, row) => total + row.credit, 0)

	if (normalizedRows.length === 0) {
		return NextResponse.json(
			{ message: "Enter at least one opening balance line." },
			{ status: 400 }
		)
	}

	if (normalizedRows.some(row => row.debit > 0 && row.credit > 0)) {
		return NextResponse.json(
			{ message: "Each account must use either debit or credit, not both." },
			{ status: 400 }
		)
	}

	if (Math.abs(totalDebit - totalCredit) >= 0.01 || totalDebit <= 0) {
		return NextResponse.json(
			{ message: "Opening debit and credit totals must be balanced." },
			{ status: 400 }
		)
	}

	const db = createDBClient()
	const candidateCodes = Array.from(
		new Set(normalizedRows.flatMap(row => getAccountCandidates(row.accountCode)))
	)
	const accountRows = await db
		.select({
			id: financeChartAccounts.id,
			accountCode: financeChartAccounts.accountCode,
		})
		.from(financeChartAccounts)
		.where(inArray(financeChartAccounts.accountCode, candidateCodes))

	const accountByCode = new Map(accountRows.map(row => [row.accountCode, row.id]))
	const rowsWithAccounts = normalizedRows.map(row => {
		const resolvedCode = getAccountCandidates(row.accountCode).find(code => accountByCode.has(code))
		return {
			...row,
			accountId: resolvedCode ? accountByCode.get(resolvedCode) : null,
			resolvedCode,
		}
	})
	const missingAccounts = rowsWithAccounts
		.filter(row => !row.accountId)
		.map(row => `${row.accountCode}${row.accountName ? ` ${row.accountName}` : ""}`)

	if (missingAccounts.length > 0) {
		return NextResponse.json(
			{ message: `Missing GL account mapping for: ${missingAccounts.join(", ")}.` },
			{ status: 400 }
		)
	}

	const now = new Date()

	await db.transaction(async tx => {
		const [entry] = await tx
			.insert(glJournalEntries)
			.values({
				entryDate: OPENING_ENTRY_DATE,
				description: "Opening trial balance",
				referenceNo: OPENING_ENTRY_REFERENCE,
				period: "Opening 2026",
				currencyCode: "PHP",
				exchangeRate: "1.000000",
				status: "Posted",
				fiscalYear: "2026",
				notes: "Posted from setup opening trial balance.",
				sourceModule: "setup",
				sourceDocumentType: "opening-trial-balance",
				sourceDocumentId: "opening-trial-balance",
				sourceReference: "Opening Trial Balance",
				isManual: true,
				preparerId: session.user.id,
				postedById: session.user.id,
				postedAt: now,
				createdById: session.user.id,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				target: glJournalEntries.referenceNo,
				set: {
					entryDate: OPENING_ENTRY_DATE,
					description: "Opening trial balance",
					period: "Opening 2026",
					currencyCode: "PHP",
					exchangeRate: "1.000000",
					status: "Posted",
					fiscalYear: "2026",
					notes: "Posted from setup opening trial balance.",
					sourceModule: "setup",
					sourceDocumentType: "opening-trial-balance",
					sourceDocumentId: "opening-trial-balance",
					sourceReference: "Opening Trial Balance",
					isManual: true,
					preparerId: session.user.id,
					postedById: session.user.id,
					postedAt: now,
					updatedAt: now,
				},
			})
			.returning({ id: glJournalEntries.id })

		if (!entry) {
			throw new Error("Unable to create opening trial balance journal entry.")
		}

		await tx.delete(glJournalEntryLines).where(eq(glJournalEntryLines.entryId, entry.id))

		await tx.insert(glJournalEntryLines).values(
			rowsWithAccounts.map((row, index) => ({
				entryId: entry.id,
				lineNo: index + 1,
				accountId: row.accountId,
				debitAmount: row.debit.toFixed(2),
				creditAmount: row.credit.toFixed(2),
				currencyAmount: (row.debit || row.credit).toFixed(2),
				remarks:
					row.notes ||
					`Opening balance for ${row.accountName || row.resolvedCode || row.accountCode}`,
				createdAt: now,
				updatedAt: now,
			}))
		)
	})

	return NextResponse.json({
		ok: true,
		referenceNo: OPENING_ENTRY_REFERENCE,
		totalDebit,
		totalCredit,
	})
}
