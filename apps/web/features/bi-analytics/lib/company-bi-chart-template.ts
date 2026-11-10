import type { CompanyBiDataset, CompanyBiWidget } from "@repo/contracts/company-bi"

/** Older selections saved a metric/chart pair. Render one activity card per account. */
export function biAccountActivityWidgets(widgets: readonly CompanyBiWidget[]) {
	const accounts = new Map<string, CompanyBiWidget>()
	for (const widget of widgets) {
		if (!widget.datasetKey.startsWith("account:")) continue
		const existing = accounts.get(widget.datasetKey)
		if (!existing || (existing.visualization === "metric" && widget.visualization !== "metric")) {
			accounts.set(widget.datasetKey, widget)
		}
	}
	return [...accounts.values()]
}

export function biAccountChartType(type?: string): "area" | "bar" | "line" {
	if (type === "expense" || type === "income" || type === "contra_income") return "bar"
	if (type === "liability" || type === "equity") return "line"
	return "area"
}

/** Choose by financial meaning, never by the account's position in the catalog. */
export function biAccountItemChart(
	dataset: CompanyBiDataset | undefined,
	_catalog: CompanyBiDataset[]
) {
	return { visualization: biAccountChartType(dataset?.account?.type), dataset }
}

export function biSelectedAllocation(accounts: CompanyBiDataset[], type: string) {
	const selected = accounts.filter(item => item.account?.type === type)
	const balance = ["asset", "liability", "equity"].includes(type)
	const normal = type === "asset" || type === "expense" ? "debit" : "credit"
	return {
		unavailable: selected.some(item =>
			balance ? typeof item.balances?.closing !== "string" : item.total === null
		),
		rows: selected.map(item => {
			const value = balance ? item.balances?.closing : item.total
			// Preserve signs, including contra balances; the renderer switches negative pies to bars.
			const signed = value ?? "0"
			const inverted = item.account?.normalBalance !== normal
			return {
				key: item.key,
				label: item.label,
				values: {
					value:
						inverted && signed !== "0"
							? signed.startsWith("-")
								? signed.slice(1)
								: `-${signed}`
							: signed,
				},
			}
		}),
	}
}
