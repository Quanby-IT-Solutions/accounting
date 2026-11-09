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
	debitAmount: string
	creditAmount: string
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
