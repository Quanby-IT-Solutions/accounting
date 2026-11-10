/** Preserve cents even when a numeric(16,2) balance exceeds Number safe precision. */
export function reportAmount(value: string | null | undefined) {
	if (value === null || value === undefined) return "Unavailable"
	const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
	if (!match) return "Invalid amount"
	const whole = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(
		BigInt(match[2]!)
	)
	return `${match[1]}${whole}.${(match[3] ?? "").padEnd(2, "0")}`
}

export function reportMoney(value: string | null | undefined, currencyCode = "PHP") {
	const amount = reportAmount(value)
	if (amount === "Unavailable" || amount === "Invalid amount") return amount
	const prefix = currencyCode === "PHP" ? "₱" : `${currencyCode} `
	return amount.startsWith("-") ? `-${prefix}${amount.slice(1)}` : `${prefix}${amount}`
}
