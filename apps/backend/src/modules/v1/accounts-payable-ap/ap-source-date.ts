import { BadRequestException } from "@nestjs/common"
import { z } from "zod"

import { businessDateKey } from "../sales-controls/business-day"

const SourceDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })])

/** Date-only source values represent their Philippine business date, never today's date. */
export function apSourceDate(
	value: string | undefined,
	label: string,
	required = false
): Date | null {
	if (value === undefined) {
		if (required) throw new BadRequestException(`${label} is required.`)
		return null
	}
	if (!SourceDate.safeParse(value).success)
		throw new BadRequestException(
			`${label} must be a valid calendar date or timestamp with a time zone.`
		)
	const parsed = new Date(value.length === 10 ? `${value}T00:00:00+08:00` : value)
	if (!Number.isFinite(parsed.getTime())) throw new BadRequestException(`${label} is invalid.`)
	return parsed
}

export function apPaidAt(value: string | undefined, invoiceDate: Date, now = new Date()): Date {
	const paidAt = apSourceDate(value, "Payment date") ?? now
	if (paidAt.getTime() > now.getTime())
		throw new BadRequestException("Payment date cannot be in the future.")
	if (businessDateKey(paidAt) < businessDateKey(invoiceDate))
		throw new BadRequestException("Payment date cannot precede the supplier invoice date.")
	return paidAt
}
