import { BadRequestException } from "@nestjs/common"

import { businessDateKey } from "../sales-controls/business-day"

export type CanonicalPostingLineInput = {
	accountCode: string
	debit: string | number
	credit: string | number
	memo?: string | null
}

export type CanonicalSourceIdentity = {
	companyId: string
	sourceModule: string
	sourceDocumentType: string
	sourceDocumentId: string
}

const MONTH_LABELS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const

function money(value: string | number) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed)) {
		throw new BadRequestException("Posting amounts must be valid numbers.")
	}
	return Math.round((parsed + Number.EPSILON) * 100) / 100
}

export function derivePostingPeriod(value: Date | string) {
	const date = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(date.getTime())) {
		throw new BadRequestException("A valid source transaction date is required for posting.")
	}

	const businessDate = businessDateKey(date)
	const year = Number(businessDate.slice(0, 4))
	const periodNo = Number(businessDate.slice(5, 7))
	const month = String(periodNo).padStart(2, "0")
	return {
		fiscalYear: String(year),
		period: `${year}-${month}`,
		periodNo,
		label: `${MONTH_LABELS[periodNo - 1]} ${year}`,
	}
}

export function prepareCanonicalLines(lines: CanonicalPostingLineInput[]) {
	const normalized = lines
		.map(line => {
			const debit = money(line.debit)
			const credit = money(line.credit)
			if (debit < 0 || credit < 0) {
				throw new BadRequestException("Posting amounts cannot be negative.")
			}
			if (debit > 0 && credit > 0) {
				throw new BadRequestException("A posting line cannot contain both a debit and a credit.")
			}
			return {
				accountCode: line.accountCode.trim().toUpperCase(),
				debit,
				credit,
				memo: line.memo?.trim() || null,
			}
		})
		.filter(line => line.debit > 0 || line.credit > 0)

	if (normalized.length < 2) {
		throw new BadRequestException("A posting must contain at least two non-zero lines.")
	}
	if (normalized.some(line => !line.accountCode)) {
		throw new BadRequestException("Every posting line requires an account code.")
	}

	const totalDebit = normalized.reduce((sum, line) => sum + line.debit, 0)
	const totalCredit = normalized.reduce((sum, line) => sum + line.credit, 0)
	if (Math.abs(totalDebit - totalCredit) > 0.009) {
		throw new BadRequestException("Posting debits and credits must balance.")
	}

	return {
		lines: normalized.map(line => ({
			accountCode: line.accountCode,
			debit: line.debit.toFixed(2),
			credit: line.credit.toFixed(2),
			memo: line.memo,
		})),
		totalDebit: totalDebit.toFixed(2),
		totalCredit: totalCredit.toFixed(2),
	}
}

export function buildCanonicalSourceKey(source: CanonicalSourceIdentity) {
	return [source.companyId, source.sourceModule, source.sourceDocumentType, source.sourceDocumentId]
		.map(value => value.trim())
		.join(":")
}

export function assertOpenPostingPeriod(status: string, period: string) {
	if (status.trim().toLowerCase() !== "open") {
		throw new BadRequestException(
			`Accounting period ${period} is closed and cannot accept postings.`
		)
	}
}
