import type { CompanyBiDataset } from "@repo/contracts/company-bi"

// Aggregate monetary values in minor units; convert to numbers only in the chart renderer.
export function biCents(value: string): bigint {
	const negative = value.startsWith("-")
	const [whole = "0", fraction = ""] = value.replace(/^-/, "").split(".")
	const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2))
	return negative ? -cents : cents
}

export function biDecimal(value: bigint): string {
	const absolute = value < 0n ? -value : value
	return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}

export function biBalanceSum(
	accounts: CompanyBiDataset[],
	field: "opening" | "closing" | "debits" | "credits",
	type?: string
) {
	const relevant = accounts.filter(item => !type || item.account?.type === type)
	if (!relevant.length || relevant.some(item => typeof item.balances?.[field] !== "string"))
		return null
	return biDecimal(
		relevant.reduce((sum, item) => {
			const sign =
				(type === "asset" && item.account?.normalBalance === "credit") ||
				(type === "liability" && item.account?.normalBalance === "debit")
					? -1n
					: 1n
			return sum + sign * biCents(item.balances![field]!)
		}, 0n)
	)
}

export function biCashTrend(accounts: CompanyBiDataset[]): CompanyBiDataset["rows"] {
	const buckets = new Map<string, { label: string; inflow: bigint; outflow: bigint }>()
	for (const account of accounts) {
		for (const row of account.rows) {
			const bucket = buckets.get(row.key) ?? { label: row.label, inflow: 0n, outflow: 0n }
			bucket.inflow += biCents(row.values.debits ?? "0")
			bucket.outflow += biCents(row.values.credits ?? "0")
			buckets.set(row.key, bucket)
		}
	}
	return [...buckets.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([key, bucket]) => ({
			key,
			label: bucket.label,
			values: {
				inflow: biDecimal(bucket.inflow),
				outflow: biDecimal(bucket.outflow),
				net: biDecimal(bucket.inflow - bucket.outflow),
			},
		}))
}
