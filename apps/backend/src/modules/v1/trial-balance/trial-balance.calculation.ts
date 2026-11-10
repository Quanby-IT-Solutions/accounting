import { createHash } from "node:crypto"

import { formatMoneyCents, recordedMoneyCents } from "../payments/effective-invoice-amount"

export const cents = recordedMoneyCents
export const money = formatMoneyCents
export type ReportingAccount = {
	accountId: number | null
	accountCode: string
	accountName: string
	classification: string | null
	normalBalance: "debit" | "credit" | null
}
export type ReportingLedgerLine = ReportingAccount & {
	primaryAccountId?: number | null
	lineId: number
	entryId: number
	entryDate: Date
	referenceNo: string
	description: string
	sourceModule: string | null
	sourceDocumentType: string | null
	sourceRecordId?: string | null
	lineNo?: number
	entryStatus?: string
	debitAmount: string
	creditAmount: string
}

/** Reporting boundaries are business dates in Manila, independently of server timezone. */
export function reportingDateRange(fiscalYear: string, month?: number) {
	if (!/^\d{4}$/.test(fiscalYear) || Number(fiscalYear) < 1900 || Number(fiscalYear) > 9999)
		throw new RangeError("Select a valid four-digit reporting year.")
	if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12))
		throw new RangeError("Select a calendar month from 1 to 12.")
	const year = Number(fiscalYear)
	const startMonth = month === undefined ? 0 : month - 1
	const endMonth = month === undefined ? 12 : month
	return {
		start: new Date(Date.UTC(year, startMonth, 1) - 8 * 60 * 60 * 1000),
		end: new Date(Date.UTC(year, endMonth, 1) - 8 * 60 * 60 * 1000 - 1),
	}
}

/** Includes prior history and COA metadata, so a backdated posting or remapping is detectable. */
export function reportingSourceFingerprint(
	accounts: ReportingAccount[],
	rows: ReportingLedgerLine[]
) {
	const orderedAccounts = accounts
		.map(account => ({ ...account }))
		.sort((a, b) => a.accountCode.localeCompare(b.accountCode))
	const orderedRows = rows
		.map(row => ({ ...row, entryDate: row.entryDate.toISOString() }))
		.sort((a, b) => a.lineId - b.lineId)
	return createHash("sha256")
		.update(JSON.stringify([orderedAccounts, orderedRows]))
		.digest("hex")
}

export type SnapshotLedgerRow = {
	sourceLineId: number
	entryId: number
	lineNo: number
	entryDate: Date
	referenceNo: string
	description: string
	sourceModule: string | null
	sourceDocumentType: string | null
	sourceRecordId: string | null
	debitAmount: string
	creditAmount: string
}

/** Signed debit-positive balances retain abnormal balances without applying normal-side guesses. */
export function calculateSnapshotLedger(
	beginning: { beginningBalance: string; beginningBalanceSide: string },
	rows: SnapshotLedgerRow[],
	start: Date,
	end: Date
) {
	let opening =
		cents(beginning.beginningBalance) * (beginning.beginningBalanceSide === "credit" ? -1n : 1n)
	const sorted = [...rows].sort(
		(a, b) =>
			a.entryDate.getTime() - b.entryDate.getTime() ||
			a.entryId - b.entryId ||
			a.lineNo - b.lineNo ||
			a.sourceLineId - b.sourceLineId
	)
	for (const row of sorted)
		if (row.entryDate < start) opening += cents(row.debitAmount) - cents(row.creditAmount)
	let running = opening
	let debit = 0n
	let credit = 0n
	const lines = sorted
		.filter(row => row.entryDate >= start && row.entryDate <= end)
		.map(row => {
			debit += cents(row.debitAmount)
			credit += cents(row.creditAmount)
			running += cents(row.debitAmount) - cents(row.creditAmount)
			return {
				...row,
				debitAmount: money(cents(row.debitAmount)),
				creditAmount: money(cents(row.creditAmount)),
				runningBalance: money(running),
			}
		})
	return {
		beginningBalance: money(opening),
		totalDebit: money(debit),
		totalCredit: money(credit),
		endingBalance: money(running),
		lines,
	}
}

export function calculateBalances(
	accounts: ReportingAccount[],
	rows: ReportingLedgerLine[],
	start: Date,
	end: Date
) {
	const map = new Map<
		string,
		ReportingAccount & { beginning: bigint; debit: bigint; credit: bigint }
	>()
	for (const account of accounts)
		map.set(account.accountCode, { ...account, beginning: 0n, debit: 0n, credit: 0n })
	const entries = new Set<number>()
	let sourceLineCount = 0
	for (const row of rows) {
		if (row.entryDate > end) continue
		const key =
			row.accountId === null && row.accountCode === "UNKNOWN"
				? `unmapped:${row.lineId}`
				: row.accountCode
		const account = map.get(key) ?? { ...row, beginning: 0n, debit: 0n, credit: 0n }
		if (row.entryDate < start) account.beginning += cents(row.debitAmount) - cents(row.creditAmount)
		else {
			account.debit += cents(row.debitAmount)
			account.credit += cents(row.creditAmount)
			entries.add(row.entryId)
			sourceLineCount++
		}
		map.set(key, account)
	}
	let totalDebit = 0n
	let totalCredit = 0n
	const lines = [...map.values()]
		.sort((a, b) => a.accountCode.localeCompare(b.accountCode, undefined, { numeric: true }))
		.map((account, index) => {
			const net = account.beginning + account.debit - account.credit
			const debit = net > 0n ? net : 0n
			const credit = net < 0n ? -net : 0n
			totalDebit += debit
			totalCredit += credit
			return {
				lineNo: index + 1,
				accountId: account.accountId,
				accountCode: account.accountCode,
				accountName: account.accountName,
				classification: account.classification,
				normalBalance: account.normalBalance,
				beginningBalance: money(account.beginning < 0n ? -account.beginning : account.beginning),
				beginningBalanceSide:
					account.beginning > 0n
						? ("debit" as const)
						: account.beginning < 0n
							? ("credit" as const)
							: ("zero" as const),
				periodDebit: money(account.debit),
				periodCredit: money(account.credit),
				endingDebit: money(debit),
				endingCredit: money(credit),
				variance: money(net),
			}
		})
	return {
		lines,
		totalDebit: money(totalDebit),
		totalCredit: money(totalCredit),
		variance: money(totalDebit - totalCredit),
		isBalanced: totalDebit === totalCredit,
		sourceEntryCount: entries.size,
		sourceLineCount,
	}
}
