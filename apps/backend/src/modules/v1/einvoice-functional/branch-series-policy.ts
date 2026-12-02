import { BadRequestException } from "@nestjs/common"

import { formatInvoiceNumber } from "@repo/contracts/receipt-template"

export type PrintedSeriesNamespace = {
	prefix: string
	startNo: number
	endNo: number
	digits: number
}

export function assertValidPrintedSeriesNamespace(series: PrintedSeriesNamespace): void {
	try {
		if (typeof series.prefix !== "string" || series.startNo > series.endNo)
			throw new Error("Enter a valid invoice series range.")
		formatInvoiceNumber(series.startNo, series.digits)
		formatInvoiceNumber(series.endNo, series.digits)
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Enter a valid invoice series range."
		)
	}
}

function overlaps(leftStart: bigint, leftEnd: bigint, rightStart: bigint, rightEnd: bigint) {
	return leftStart <= rightEnd && rightStart <= leftEnd
}

/** Compare the actual fixed-width printed numbers, including numeric prefix/padding aliases. */
export function printedSeriesNamespacesCollide(
	left: PrintedSeriesNamespace,
	right: PrintedSeriesNamespace
): boolean {
	assertValidPrintedSeriesNamespace(left)
	assertValidPrintedSeriesNamespace(right)
	const leftPrefix = left.prefix.trim().toLowerCase()
	const rightPrefix = right.prefix.trim().toLowerCase()
	const numericLeft = /^\d*$/.test(leftPrefix)
	const numericRight = /^\d*$/.test(rightPrefix)
	if (numericLeft || numericRight) {
		if (!numericLeft || !numericRight) return false
		// The existing document-number key ignores leading zeros in all-numeric numbers.
		const leftBase = BigInt(leftPrefix || "0") * 10n ** BigInt(left.digits)
		const rightBase = BigInt(rightPrefix || "0") * 10n ** BigInt(right.digits)
		return overlaps(
			leftBase + BigInt(left.startNo),
			leftBase + BigInt(left.endNo),
			rightBase + BigInt(right.startNo),
			rightBase + BigInt(right.endNo)
		)
	}
	if (leftPrefix.length + left.digits !== rightPrefix.length + right.digits) return false
	const [short, long, shortPrefix, longPrefix] =
		leftPrefix.length <= rightPrefix.length
			? [left, right, leftPrefix, rightPrefix]
			: [right, left, rightPrefix, leftPrefix]
	if (!longPrefix.startsWith(shortPrefix)) return false
	const extension = longPrefix.slice(shortPrefix.length)
	if (!/^\d*$/.test(extension)) return false
	const longBase = BigInt(extension || "0") * 10n ** BigInt(long.digits)
	return overlaps(
		BigInt(short.startNo),
		BigInt(short.endNo),
		longBase + BigInt(long.startNo),
		longBase + BigInt(long.endNo)
	)
}

export function assertNoPrintedSeriesCollision(
	candidate: PrintedSeriesNamespace,
	peers: readonly PrintedSeriesNamespace[]
): void {
	assertValidPrintedSeriesNamespace(candidate)
	if (peers.some(peer => printedSeriesNamespacesCollide(candidate, peer)))
		throw new BadRequestException(
			"This invoice prefix and range overlap another configured series. Choose a distinct prefix or a non-overlapping range."
		)
}
