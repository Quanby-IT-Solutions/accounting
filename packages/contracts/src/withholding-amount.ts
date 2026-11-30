import { findWithholdingAtc } from "./expanding-withholding-tax.js"

function signedCents(value: string) {
	const parsed = Number(value)
	if (!Number.isFinite(parsed)) return 0n
	return BigInt(Math.trunc(Math.round((parsed + Number.EPSILON) * 100)))
}

function centsText(value: bigint) {
	const sign = value < 0n ? "-" : ""
	const absolute = value < 0n ? -value : value
	return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}

/** Rate × net-of-VAT, in exact cents. A rate above 1 is treated as a percent. */
export function withholdingOnNet(net: string, rate: number | null | undefined) {
	if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) return null
	const fraction = rate > 1 ? rate / 100 : rate
	const millionths = BigInt(Math.round(fraction * 1_000_000))
	if (millionths <= 0n) return null
	const base = signedCents(net)
	const product = base * millionths
	const sign = product < 0n ? -1n : 1n
	const absolute = product < 0n ? -product : product
	return centsText((sign * (absolute + 500_000n)) / 1_000_000n)
}

/** Statutory ATC rate, or an explicit settings rate when the code is not in the ATC table. */
export function withholdingForAtc(
	net: string,
	atc: string | null | undefined,
	settingsRate?: number | null
) {
	const code = atc?.trim().toUpperCase() || null
	const statutory = code ? findWithholdingAtc(code)?.taxRate : undefined
	const rate = statutory ?? (settingsRate && settingsRate > 0 ? settingsRate : null)
	return { atc: code, withholding: withholdingOnNet(net, rate), hasCode: Boolean(code) }
}
