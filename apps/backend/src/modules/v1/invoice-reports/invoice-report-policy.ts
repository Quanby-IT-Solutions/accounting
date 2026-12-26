import { BadRequestException } from "@nestjs/common"

import type { V1Inputs } from "@/config/contract-types"

export type InvoiceReportInput = V1Inputs["invoiceReports"]["overview"]
export const INVOICE_REPORT_PREVIEW_LIMIT = 100
export const INVOICE_REPORT_EXPORT_LIMIT = 10_000
export const REPORT_STATUSES = [
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
] as const
const DELIVERY_STATUSES = ["not_sent", "pending", "sent", "failed", "unknown"] as const
const SALES_CHANNELS = ["online", "physical", "unclassified"] as const

/** Validate again at the service boundary, including direct internal callers. */
export function validateInvoiceReportInput(input: InvoiceReportInput): InvoiceReportInput {
	const civilDay = (value: unknown) => {
		if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
		if (value.startsWith("0000-")) return NaN
		const date = new Date(`${value}T00:00:00Z`)
		return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
			? date.getTime()
			: NaN
	}
	const from = civilDay(input.from),
		to = civilDay(input.to),
		days = (to - from) / 86_400_000 + 1
	if (!Number.isInteger(days) || days < 1 || days > 366)
		throw new BadRequestException("Select real calendar dates covering 1 to 366 days.")
	if (
		(input.branchId !== undefined &&
			(!Number.isSafeInteger(input.branchId) || input.branchId <= 0)) ||
		(input.status !== undefined && !REPORT_STATUSES.includes(input.status)) ||
		(input.deliveryStatus !== undefined && !DELIVERY_STATUSES.includes(input.deliveryStatus)) ||
		(input.salesChannel !== undefined && !SALES_CHANNELS.includes(input.salesChannel)) ||
		(input.ownBillingOnly !== undefined && typeof input.ownBillingOnly !== "boolean") ||
		(input.search !== undefined &&
			(typeof input.search !== "string" || input.search.trim().length > 100))
	)
		throw new BadRequestException("Invalid invoice report filter.")
	return {
		from: input.from,
		to: input.to,
		branchId: input.branchId,
		status: input.status,
		deliveryStatus: input.deliveryStatus,
		salesChannel: input.salesChannel,
		search: input.search?.trim() || undefined,
		ownBillingOnly: input.ownBillingOnly,
	}
}

export function reportCount(value: string | number): number {
	const count = Number(value)
	if (!Number.isSafeInteger(count) || count < 0)
		throw new BadRequestException("The report is too large. Select a narrower range.")
	return count
}
