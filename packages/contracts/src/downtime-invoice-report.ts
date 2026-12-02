export const DOWNTIME_INVOICE_REPORT_NAME = "Invoices Issued During Downtime (Offline)"

export type DowntimeInvoiceRow = {
	id: string
	source: "offline" | "paper"
	/** Actual paper-register key, never a legacy invoice ID. */
	paperRecordId?: number | null
	provisionalNumber: string
	finalNumber: string | null
	offlineCreatedAt: string
	syncedAt: string | null
	deviceId: string | null
	issuedBy: string | null
	userId: string | null
	customerName: string | null
	customerTin: string | null
	vatable: string
	vat: string
	exempt: string
	zeroRated: string
	total: string
	status: string
	noticeNumber: string | null
}

export type DowntimeInvoiceFilter = {
	from: string
	to: string
	deviceOrUser?: string | null
}

export type DowntimeInvoiceTotals = {
	count: number
	vatable: string
	vat: string
	exempt: string
	zeroRated: string
	total: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

function money(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return (Number.isFinite(parsed) ? parsed : 0).toFixed(2)
}

function add(left: string, right: string) {
	return (Number(left) + Number(right)).toFixed(2)
}

/** Calendar date in Philippine time for an exact UTC timestamp or a date-only value. */
export function philippineDay(value: string) {
	if (DAY.test(value)) return value
	const time = Date.parse(value)
	if (!Number.isFinite(time)) return ""
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-CA", {
			timeZone: "Asia/Manila",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		})
			.formatToParts(new Date(time))
			.map(part => [part.type, part.value])
	)
	return `${parts.year}-${parts.month}-${parts.day}`
}

export function filterDowntimeInvoices(
	rows: readonly DowntimeInvoiceRow[],
	filter: DowntimeInvoiceFilter
) {
	if (!DAY.test(filter.from) || !DAY.test(filter.to) || filter.from > filter.to)
		throw new Error("Enter a valid date range.")
	const needle = filter.deviceOrUser?.trim().toLowerCase() ?? ""
	return rows
		.filter(row => {
			const day = philippineDay(row.offlineCreatedAt)
			if (!day || day < filter.from || day > filter.to) return false
			if (!needle) return true
			return [row.deviceId, row.issuedBy, row.userId, row.provisionalNumber]
				.filter(Boolean)
				.some(value => String(value).toLowerCase().includes(needle))
		})
		.sort(
			(left, right) =>
				left.offlineCreatedAt.localeCompare(right.offlineCreatedAt) ||
				left.id.localeCompare(right.id)
		)
}

export function downtimeInvoiceTotals(rows: readonly DowntimeInvoiceRow[]): DowntimeInvoiceTotals {
	return rows.reduce<DowntimeInvoiceTotals>(
		(totals, row) => ({
			count: totals.count + 1,
			vatable: add(totals.vatable, money(row.vatable)),
			vat: add(totals.vat, money(row.vat)),
			exempt: add(totals.exempt, money(row.exempt)),
			zeroRated: add(totals.zeroRated, money(row.zeroRated)),
			total: add(totals.total, money(row.total)),
		}),
		{ count: 0, vatable: "0.00", vat: "0.00", exempt: "0.00", zeroRated: "0.00", total: "0.00" }
	)
}

export type DowntimeReportHeader = {
	companyName: string
	tin: string
	address: string
	from: string
	to: string
	deviceOrUser?: string | null
	generatedAt: string
}

function csvCell(value: string | number | null | undefined) {
	const text = value === null || value === undefined ? "" : String(value)
	return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export const DOWNTIME_REPORT_COLUMNS = [
	"Provisional offline no.",
	"Final SN",
	"Offline created date/time",
	"Sync date/time",
	"Device ID",
	"Issued by",
	"Customer",
	"TIN",
	"VATable",
	"VAT",
	"Exempt",
	"Zero-rated",
	"Total",
	"Status",
	"Offline Sync Adjustment Notice SN",
] as const

export function downtimeInvoiceCsv(
	header: DowntimeReportHeader,
	rows: readonly DowntimeInvoiceRow[]
) {
	const totals = downtimeInvoiceTotals(rows)
	const lines = [
		DOWNTIME_INVOICE_REPORT_NAME,
		csvCell(header.companyName),
		`TIN: ${header.tin || "—"}`,
		csvCell(header.address || "—"),
		`Period: ${header.from} to ${header.to}`,
		`Device or user: ${header.deviceOrUser?.trim() || "All"}`,
		`Generated: ${header.generatedAt}`,
		"BIR checklist item 15. Read-only report of invoices issued while the system was offline or during downtime.",
		DOWNTIME_REPORT_COLUMNS.join(","),
		...rows.map(row =>
			[
				row.provisionalNumber,
				row.finalNumber ?? "",
				row.offlineCreatedAt,
				row.syncedAt ?? "",
				row.deviceId ?? "",
				row.issuedBy ?? "",
				row.customerName ?? "",
				row.customerTin ?? "",
				money(row.vatable),
				money(row.vat),
				money(row.exempt),
				money(row.zeroRated),
				money(row.total),
				row.status,
				row.noticeNumber ?? "",
			]
				.map(csvCell)
				.join(",")
		),
		[
			"TOTALS",
			"",
			"",
			"",
			"",
			"",
			String(totals.count),
			"",
			totals.vatable,
			totals.vat,
			totals.exempt,
			totals.zeroRated,
			totals.total,
			"",
			"",
		].join(","),
	]
	return `\uFEFF${lines.join("\r\n")}\r\n`
}

export function downtimePaperTotal(input: {
	vatable?: string | null
	vat?: string | null
	exempt?: string | null
	zeroRated?: string | null
	total?: string | null
}) {
	const supplied = input.total?.trim()
	if (supplied) return money(supplied)
	return [input.vatable, input.vat, input.exempt, input.zeroRated].reduce<string>(
		(sum, value) => add(sum, money(value ?? "0")),
		"0.00"
	)
}
