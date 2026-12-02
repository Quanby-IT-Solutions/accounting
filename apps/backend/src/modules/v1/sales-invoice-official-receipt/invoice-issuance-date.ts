import { BadRequestException } from "@nestjs/common"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"

export type InvoiceDateSource = "electronic" | "manual" | "historical"

/** Call after the transaction's invoice/numbering locks, never when the request arrives. */
export function invoiceDateAtBoundary(
	source: InvoiceDateSource,
	originalDate: string,
	now = new Date()
) {
	const businessDate =
		source === "electronic"
			? philippineDateOnly(now)
			: philippineDateOnly(parsePhilippineBusinessDate(originalDate, "Original invoice date", now))
	// This legacy timestamp column represents a civil invoice day, not an instant.
	// Keep midnight UTC encoding; createdAt/postedAt retain the actual server time.
	return { transactionDate: new Date(`${businessDate}T00:00:00Z`), businessDate }
}

/** Date-dependent evidence cannot silently move into another allowance or eligibility day. */
export function assertBenefitIssuanceDate(
	preparedAt: Date | null | undefined,
	issuedAt: Date,
	hasRecordedBenefit: boolean
) {
	if (
		hasRecordedBenefit &&
		(!preparedAt ||
			!Number.isFinite(preparedAt.getTime()) ||
			philippineDateOnly(preparedAt) !== philippineDateOnly(issuedAt))
	)
		throw new BadRequestException(
			"Reverify the statutory benefit or group discount for today's Philippine issuance date before posting."
		)
}
