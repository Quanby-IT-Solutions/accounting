const MAX_OPENING_CENTS = 9_999_999_999_999_999n

export function openingAmountCents(value: string | number | undefined) {
	const text = String(value ?? "").trim() || "0"
	if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null
	const [whole = "0", fraction = ""] = text.split(".")
	const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
	return cents <= MAX_OPENING_CENTS ? cents : null
}

export function openingAmount(cents: bigint) {
	const absolute = cents < 0n ? -cents : cents
	return `${cents < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}

export function openingMoney(cents: bigint) {
	const absolute = cents < 0n ? -cents : cents
	const whole = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(absolute / 100n)
	return `PHP ${cents < 0n ? "-" : ""}${whole}.${String(absolute % 100n).padStart(2, "0")}`
}

export function openingTotals(rows: readonly { debit: string; credit: string }[]) {
	let debit = 0n
	let credit = 0n
	let valid = true
	for (const row of rows) {
		const dr = openingAmountCents(row.debit)
		const cr = openingAmountCents(row.credit)
		if (dr === null || cr === null || (dr > 0n && cr > 0n)) valid = false
		debit += dr ?? 0n
		credit += cr ?? 0n
	}
	return {
		debit,
		credit,
		variance: debit - credit,
		valid,
		canApply: valid && rows.length > 0 && debit > 0n && debit === credit,
	}
}
