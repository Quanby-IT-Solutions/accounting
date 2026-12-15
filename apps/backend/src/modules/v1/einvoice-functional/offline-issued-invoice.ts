import { createHash } from "node:crypto"

import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import { formatInvoiceNumber } from "@repo/contracts/receipt-template"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

/** RON-342: audit rows for offline-issued invoices sit beside the reservations. */
export const OFFLINE_ISSUE_AUDIT = {
	module: "offline-numbers",
	/** One `create` row per recorded invoice: the binding of operation, number and invoice. */
	issued: "Offline issued invoice",
	/** One `update` row when the record needs review (totals, date or posting). */
	review: "Offline issued invoice review",
	/** One `void` row per refused operation, binding the printed number to it. */
	refused: "Offline issued number refused",
} as const

export type OfflineIssueInput = V1Inputs["einvoiceFunctional"]["syncOfflineIssuedInvoice"]
export type OfflineIssueResult = V1Outputs["einvoiceFunctional"]["syncOfflineIssuedInvoice"]
export type PrintedTotals = OfflineIssueInput["printedTotals"]
export type TotalsMismatch = OfflineIssueResult["mismatches"][number]
export type ReviewReason = OfflineIssueResult["reviewReasons"][number]

const HEADER_FIELDS = [
	"grossAmount",
	"discountAmount",
	"vatableAmount",
	"vatExemptAmount",
	"zeroRatedAmount",
	"outputVatAmount",
	"netAmount",
	"statutoryDiscountAmount",
	"withholdingTax",
	"amountDue",
] as const satisfies readonly (keyof PrintedTotals)[]

const LINE_FIELDS = ["grossAmount", "discountAmount", "vatAmount", "netAmount"] as const

type ServerTotals = {
	[Field in (typeof HEADER_FIELDS)[number]]: string
} & {
	lines: Array<{ lineNo: number } & { [Field in (typeof LINE_FIELDS)[number]]: string }>
}

/** The official number as it prints: the reservation's prefix and digits. */
export function reservedInvoiceNumber(prefix: string, serial: number, digits: number) {
	const body = formatInvoiceNumber(serial, digits)
	return prefix ? `${prefix}${body}` : body
}

/** The server's figures in the printed-totals shape (P05: strings, never numbers). */
export function serverTotalsView(totals: ServerTotals): PrintedTotals {
	return {
		grossAmount: totals.grossAmount,
		discountAmount: totals.discountAmount,
		vatableAmount: totals.vatableAmount,
		vatExemptAmount: totals.vatExemptAmount,
		zeroRatedAmount: totals.zeroRatedAmount,
		outputVatAmount: totals.outputVatAmount,
		netAmount: totals.netAmount,
		statutoryDiscountAmount: totals.statutoryDiscountAmount,
		withholdingTax: totals.withholdingTax,
		amountDue: totals.amountDue,
		lines: totals.lines.map(line => ({
			lineNo: line.lineNo,
			grossAmount: line.grossAmount,
			discountAmount: line.discountAmount,
			vatAmount: line.vatAmount,
			netAmount: line.netAmount,
		})),
	}
}

function sameCents(printed: string | null, server: string | null) {
	if (printed === null || server === null) return printed === server
	const left = parseInvoiceMoneyCents(printed)
	const right = parseInvoiceMoneyCents(server)
	return left !== null && right !== null && left === right
}

/**
 * Compare the phone's printed figures with the server's, in exact cents. Every
 * header figure and every line (by line number) is compared; a line printed but
 * not on the server, or the reverse, is a mismatch.
 */
export function compareOfflineTotals(printed: PrintedTotals, server: PrintedTotals) {
	const mismatches: TotalsMismatch[] = []
	for (const field of HEADER_FIELDS)
		if (!sameCents(printed[field], server[field]))
			mismatches.push({ field, lineNo: null, printed: printed[field], server: server[field] })
	const printedLines = new Map(printed.lines.map(line => [line.lineNo, line]))
	const serverLines = new Map(server.lines.map(line => [line.lineNo, line]))
	const lineNos = [...new Set([...printedLines.keys(), ...serverLines.keys()])].sort(
		(a, b) => a - b
	)
	for (const lineNo of lineNos) {
		const left = printedLines.get(lineNo)
		const right = serverLines.get(lineNo)
		for (const field of LINE_FIELDS) {
			const printedValue = left?.[field] ?? null
			const serverValue = right?.[field] ?? null
			if (!sameCents(printedValue, serverValue))
				mismatches.push({
					field: `lines.${field}`,
					lineNo,
					printed: printedValue,
					server: serverValue,
				})
		}
	}
	return mismatches
}

function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
	if (value && typeof value === "object")
		return `{${Object.keys(value as Record<string, unknown>)
			.filter(key => (value as Record<string, unknown>)[key] !== undefined)
			.sort()
			.map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
			.join(",")}}`
	return JSON.stringify(value ?? null)
}

/** The identity of one offline issue: same operation and facts, same hash. */
export function offlineIssueRequestHash(
	actorId: string,
	companyId: string,
	input: OfflineIssueInput,
	payload: unknown
) {
	return createHash("sha256")
		.update(
			canonical({
				protocol: "offline-issued-invoice-v1",
				actorId,
				companyId,
				operationId: input.operationId,
				deviceId: input.deviceId,
				reservationId: input.reservationId,
				seriesNumber: input.seriesNumber,
				invoiceNo: input.invoiceNo,
				issuedDate: input.issuedDate,
				deviceIssuedAt: input.deviceIssuedAt,
				printedTotals: input.printedTotals,
				payload,
			})
		)
		.digest("hex")
}

/** The device clock read back in UTC; null when it is not a real instant. */
export function canonicalDeviceInstant(value: string) {
	const date = new Date(value)
	if (!Number.isFinite(date.getTime())) return null
	const iso = date.toISOString()
	const expected = value.replace(
		/(?:\.(\d{1,3}))?Z$/,
		(_match, fraction: string | undefined) => `.${(fraction ?? "").padEnd(3, "0")}Z`
	)
	return iso === expected ? iso : null
}
