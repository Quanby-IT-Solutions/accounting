import { ConflictException } from "@nestjs/common"

export type ArchiveRetentionMetadata = {
	policy: "minimum-5-years-from-capture"
	minimumYears: 5
	capturedAt: string
	minimumUntil: string
	automaticPurge: false
	publicLinkExpiryIndependent: true
	offboardingAccess: "pending_business_policy"
}

function captureDate(value: Date | string): Date {
	if (typeof value === "string") {
		const fields =
			/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value)
		const day = fields ? new Date(`${fields[1]}T00:00:00Z`) : null
		if (
			!fields ||
			!day ||
			!Number.isFinite(day.getTime()) ||
			day.toISOString().slice(0, 10) !== fields[1] ||
			Number(fields[2]) > 23 ||
			Number(fields[3]) > 59 ||
			Number(fields[4]) > 59
		)
			throw new ConflictException(
				"The archive capture timestamp needs review before deriving its retention minimum."
			)
	}
	const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
	if ((!(value instanceof Date) && typeof value !== "string") || !Number.isFinite(date.getTime()))
		throw new ConflictException(
			"The archive capture timestamp needs review before deriving its retention minimum."
		)
	return date
}

/** Engineering minimum from capture, not a legal expiry, purge schedule or storage guarantee. */
export function archiveRetentionMetadata(capturedAt: Date | string): ArchiveRetentionMetadata {
	const captured = captureDate(capturedAt)
	const minimum = new Date(captured.getTime())
	const month = captured.getUTCMonth(),
		day = captured.getUTCDate(),
		year = captured.getUTCFullYear() + 5
	minimum.setUTCFullYear(year, month, 1)
	const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
	minimum.setUTCDate(Math.min(day, lastDay))
	return {
		policy: "minimum-5-years-from-capture",
		minimumYears: 5,
		capturedAt: captured.toISOString(),
		minimumUntil: minimum.toISOString(),
		automaticPurge: false,
		publicLinkExpiryIndependent: true,
		offboardingAccess: "pending_business_policy",
	}
}

type HistoryEntry = { id: string; kind: string; event: string; createdAt: Date | string }

/** Keep the earliest issued original alongside recent versions, without modifying any entry. */
export function selectArchiveHistory<T extends HistoryEntry>(candidates: readonly T[]): T[] {
	const entries = [...new Map(candidates.map(row => [row.id, row])).values()]
	const compare = (a: T, b: T) =>
		captureDate(a.createdAt).getTime() - captureDate(b.createdAt).getTime() ||
		a.id.localeCompare(b.id)
	const original = entries
		.filter(row => row.kind === "invoice" && row.event === "invoice_posted")
		.sort(compare)[0]
	const recent = entries
		.filter(row => row.id !== original?.id)
		.sort((a, b) => compare(b, a))
		.slice(0, original ? 99 : 100)
	return (original ? [...recent, original] : recent).sort((a, b) => compare(b, a))
}
