/**
 * Adjustment serials are a different series from invoices.
 *
 * The old ADJ-YYYY-NNNNNN value was the shared adjustment_documents id, so a
 * void, a return, and a refund consumed one counter. That skipped numbers
 * inside each document type and was not issued in that type's own order.
 *
 * Each adjustment type now has its own company series (and its own branch
 * series when one is configured). The prefix is letters plus a hyphen, so the
 * serial cannot equal a numeric invoice number:
 *
 * - void: VD- (Void Adjustment No.)
 * - cancelled sale: CX- (Cancelled Sale No.)
 * - sales return / credit memo: CM- (Credit Memo No.)
 * - refund: RF- (Refund No.)
 * - correction: CR- (Correction No.)
 * - debit memo: DM- (Debit Memo No.)
 * - offline sync adjustment: OS- (Offline Sync Adjustment No.)
 *
 * Existing ADJ numbers stay on the issued documents. The next number in a
 * series is the greater of the configured cursor and one more than the highest
 * number already issued in that series.
 */

export const ADJUSTMENT_SERIES = [
	{
		documentType: "void",
		seriesType: "void_adjustment",
		code: "VD",
		prefix: "VD-",
		label: "Void Adjustment No.",
		title: "Void adjustment",
		reportType: "void",
	},
	{
		documentType: "cancelled_sale",
		seriesType: "cancelled_sale",
		code: "CX",
		prefix: "CX-",
		label: "Cancelled Sale No.",
		title: "Cancelled sale",
		reportType: "void",
	},
	{
		documentType: "sales_return",
		seriesType: "credit_memo",
		code: "CM",
		prefix: "CM-",
		label: "Credit Memo No.",
		title: "Credit memo",
		reportType: "sales_return",
	},
	{
		documentType: "refund",
		seriesType: "refund_adjustment",
		code: "RF",
		prefix: "RF-",
		label: "Refund No.",
		title: "Refund",
		reportType: "refund",
	},
	{
		documentType: "correction",
		seriesType: "correction",
		code: "CR",
		prefix: "CR-",
		label: "Correction No.",
		title: "Correction",
		reportType: null,
	},
	{
		documentType: "debit_memo",
		seriesType: "debit_memo",
		code: "DM",
		prefix: "DM-",
		label: "Debit Memo No.",
		title: "Debit memo",
		reportType: "debit_memo",
	},
	{
		documentType: "offline_sync",
		seriesType: "offline_sync_adjustment",
		code: "OS",
		prefix: "OS-",
		label: "Offline Sync Adjustment No.",
		title: "Offline sync adjustment",
		reportType: "offline_sync",
	},
] as const

export type AdjustmentDocumentKind = (typeof ADJUSTMENT_SERIES)[number]["documentType"]
export type AdjustmentSeriesType = (typeof ADJUSTMENT_SERIES)[number]["seriesType"]
export type AdjustmentReportType = Exclude<
	(typeof ADJUSTMENT_SERIES)[number]["reportType"],
	null
>

export const ADJUSTMENT_SERIES_TYPES = ADJUSTMENT_SERIES.map(series => series.seriesType)

export const ADJUSTMENT_REPORT_TYPES = [
	"void",
	"sales_return",
	"debit_memo",
	"refund",
	"offline_sync",
] as const satisfies readonly AdjustmentReportType[]

const byDocumentType = new Map(ADJUSTMENT_SERIES.map(series => [series.documentType, series]))
const bySeriesType = new Map(ADJUSTMENT_SERIES.map(series => [series.seriesType, series]))

export function adjustmentSeriesFor(documentType: string) {
	return byDocumentType.get(documentType as AdjustmentDocumentKind) ?? null
}

export function adjustmentSeriesByType(seriesType: string) {
	return bySeriesType.get(seriesType as AdjustmentSeriesType) ?? null
}

export function isAdjustmentSeriesType(seriesType: string) {
	return bySeriesType.has(seriesType as AdjustmentSeriesType)
}

export function documentTypesForReport(reportType: AdjustmentReportType) {
	return ADJUSTMENT_SERIES.filter(series => series.reportType === reportType).map(
		series => series.documentType
	)
}

export function formatAdjustmentSerial(prefix: string, serial: number, digits: number) {
	if (!Number.isInteger(digits) || digits < 6 || digits > 12)
		throw new RangeError("Adjustment serial width must be a whole number from 6 to 12.")
	if (!Number.isSafeInteger(serial) || serial < 1 || serial > 999_999_999_999)
		throw new RangeError("Adjustment serial must be a whole number from 1 to 999,999,999,999.")
	if (serial >= 10 ** digits)
		throw new RangeError(
			`Adjustment serial exceeds the configured ${digits}-digit length. Increase invoice number digits before issuing this number.`
		)
	return `${prefix}${String(serial).padStart(digits, "0")}`
}

/** Continue after numbers already issued. A configured cursor may only move forward. */
export function nextAdjustmentSerial(configuredNext: number, issuedMax: number) {
	const issuedFloor = Math.max(0, issuedMax) + 1
	const configured = Number.isSafeInteger(configuredNext) && configuredNext >= 1 ? configuredNext : 1
	return Math.max(configured, issuedFloor)
}

export function assertChronologicalIssue(
	existing: readonly { seriesNo: number; issuedAt: Date }[],
	seriesNo: number,
	issuedAt: Date
) {
	for (const row of existing) {
		const earlierIssueGetsHigherOrEqualNumber =
			row.issuedAt.getTime() < issuedAt.getTime() && row.seriesNo >= seriesNo
		const laterIssueAlreadyHoldsLowerOrEqualNumber =
			row.issuedAt.getTime() > issuedAt.getTime() && row.seriesNo <= seriesNo
		if (earlierIssueGetsHigherOrEqualNumber || laterIssueAlreadyHoldsLowerOrEqualNumber)
			throw new Error("A later issue date cannot receive a lower adjustment serial number.")
	}
}

/** An adjustment serial must not be a bare invoice number or a copy of one. */
export function adjustmentSerialCollidesWithInvoice(
	documentNo: string,
	invoiceNumbers: readonly string[]
) {
	const serial = documentNo.trim().toLowerCase()
	if (!serial || /^[0-9]+$/.test(serial)) return true
	return invoiceNumbers.some(value => value.trim().toLowerCase() === serial)
}

export function formatAdjustmentInvoiceDate(value: string | Date | null | undefined) {
	if (!value) return "—"
	const date = value instanceof Date ? value : new Date(value)
	if (!Number.isFinite(date.getTime())) return "—"
	return new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Manila",
		day: "2-digit",
		month: "short",
		year: "numeric",
	}).format(date)
}

export function referenceInvoiceNumberLine(invoiceNo: string) {
	const number = invoiceNo.trim() || "—"
	return `Reference Invoice No. ${number}`
}

export function referenceInvoiceDateLine(invoiceDate: string | Date | null | undefined) {
	return `Invoice Date ${formatAdjustmentInvoiceDate(invoiceDate)}`
}

export function offlineSyncAdjustmentNotice(input: {
	invoiceNo: string
	invoiceDate: string | Date | null | undefined
}) {
	return {
		title: "Offline sync adjustment",
		numberLine: referenceInvoiceNumberLine(input.invoiceNo),
		dateLine: referenceInvoiceDateLine(input.invoiceDate),
	}
}

type Counter = { nextNo: number; issuedMax: number; endNo: number }

/**
 * Issue serials one at a time. Callers must hold this lock for the whole
 * read-increment so overlapping issues cannot take the same number or leave a gap.
 */
export function createAdjustmentSerialLock() {
	const tails = new Map<string, Promise<unknown>>()
	return async function exclusive<T>(key: string, task: () => Promise<T> | T): Promise<T> {
		const previous = tails.get(key) ?? Promise.resolve()
		let release: () => void = () => undefined
		const gate = new Promise<void>(resolve => {
			release = resolve
		})
		const tail = previous.then(() => gate)
		tails.set(key, tail)
		await previous.catch(() => undefined)
		try {
			return await task()
		} finally {
			release()
		}
	}
}

export function claimLockedSerial(counter: Counter) {
	const serial = nextAdjustmentSerial(counter.nextNo, counter.issuedMax)
	if (serial > counter.endNo) throw new Error("Adjustment series is exhausted.")
	counter.nextNo = serial + 1
	counter.issuedMax = serial
	return serial
}
