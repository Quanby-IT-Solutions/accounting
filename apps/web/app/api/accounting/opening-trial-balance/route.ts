import { NextResponse } from "next/server"
import { inArray, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { financeChartAccounts } from "@repo/db/schema"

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

const REQUIRED_FINANCE_ACCOUNTS = [
	{ accountCode: "1010", title: "Cash in Bank - Local Currency", classification: "Asset" },
	{ accountCode: "1120", title: "Accounts Receivable - Trade", classification: "Asset" },
	{ accountCode: "1210", title: "Accounts Receivable", classification: "Asset" },
	{ accountCode: "3010", title: "Owner's Equity", classification: "Equity" },
	{ accountCode: "3000", title: "Owner's Equity", classification: "Equity" },
] as const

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

function rowsFromExecuteResult<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result) {
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	}
	return []
}

export async function POST(request: Request) {
	const session = await getSession()

	if (!session) {
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	}

	const payload = (await request.json().catch(() => null)) as {
		rows?: OpeningBalanceInput[]
	} | null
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

	try {
		const db = createDBClient()
		const now = new Date()

		await db.execute(sql`
			INSERT INTO gl_currencies (
				currency_code,
				name,
				exchange_rate_to_php,
				is_base,
				is_active,
				created_at,
				updated_at
			)
			VALUES ('PHP', 'Philippine Peso', 1.000000, true, true, ${now}, ${now})
			ON CONFLICT (currency_code)
			DO UPDATE SET
				name = EXCLUDED.name,
				exchange_rate_to_php = EXCLUDED.exchange_rate_to_php,
				is_base = true,
				is_active = true,
				updated_at = ${now}
		`)

		for (const account of REQUIRED_FINANCE_ACCOUNTS) {
			await db.execute(sql`
				INSERT INTO finance_chart_accounts (
					account_code,
					title,
					classification,
					is_active,
					created_at,
					updated_at
				)
				VALUES (
					${account.accountCode},
					${account.title},
					${account.classification},
					true,
					${now},
					${now}
				)
				ON CONFLICT (account_code)
				DO UPDATE SET
					title = EXCLUDED.title,
					classification = EXCLUDED.classification,
					is_active = true,
					updated_at = ${now}
			`)
		}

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
			const resolvedCode = getAccountCandidates(row.accountCode).find(code =>
				accountByCode.has(code)
			)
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

		await db.transaction(async tx => {
			const entryResult = await tx.execute(sql`
				INSERT INTO gl_journal_entries (
					entry_date,
					description,
					reference_no,
					period,
					currency_code,
					exchange_rate,
					status,
					fiscal_year,
					created_by_id,
					preparer_id,
					posted_by_id,
					posted_at,
					created_at,
					updated_at
				)
				VALUES (
					${OPENING_ENTRY_DATE},
					'Opening trial balance',
					${OPENING_ENTRY_REFERENCE},
					'Opening 2026',
					'PHP',
					1.000000,
					'Posted',
					'2026',
					${session.user.id},
					${session.user.id},
					${session.user.id},
					${now},
					${now},
					${now}
				)
				ON CONFLICT (reference_no)
				DO UPDATE SET
					entry_date = EXCLUDED.entry_date,
					description = EXCLUDED.description,
					period = EXCLUDED.period,
					currency_code = EXCLUDED.currency_code,
					exchange_rate = EXCLUDED.exchange_rate,
					status = EXCLUDED.status,
					fiscal_year = EXCLUDED.fiscal_year,
					created_by_id = COALESCE(gl_journal_entries.created_by_id, EXCLUDED.created_by_id),
					preparer_id = COALESCE(gl_journal_entries.preparer_id, EXCLUDED.preparer_id),
					posted_by_id = EXCLUDED.posted_by_id,
					posted_at = EXCLUDED.posted_at,
					updated_at = ${now}
				RETURNING id
			`)
			const [entry] = rowsFromExecuteResult<{ id: number }>(entryResult)

			if (!entry) {
				throw new Error("Unable to create opening trial balance journal entry.")
			}

			await tx.execute(sql`
				DELETE FROM gl_journal_entry_lines
				WHERE entry_id = ${entry.id}
			`)

			for (const [index, row] of rowsWithAccounts.entries()) {
				await tx.execute(sql`
					INSERT INTO gl_journal_entry_lines (
						entry_id,
						line_no,
						account_id,
						debit_amount,
						credit_amount,
						currency_amount,
						remarks,
						created_at,
						updated_at
					)
					VALUES (
						${entry.id},
						${index + 1},
						${row.accountId},
						${row.debit.toFixed(2)},
						${row.credit.toFixed(2)},
						${(row.debit || row.credit).toFixed(2)},
						${row.notes || `Opening balance for ${row.accountName || row.resolvedCode || row.accountCode}`},
						${now},
						${now}
					)
				`)
			}
		})

		return NextResponse.json({
			ok: true,
			referenceNo: OPENING_ENTRY_REFERENCE,
			totalDebit,
			totalCredit,
		})
	} catch (error) {
		console.error("[opening-trial-balance] Failed to save opening balances.", error)
		return NextResponse.json(
			{
				message:
					"Unable to save opening balances. Please check the deployed server logs for [opening-trial-balance].",
			},
			{ status: 500 }
		)
	}
}
