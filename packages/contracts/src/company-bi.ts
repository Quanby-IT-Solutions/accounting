type CompanyBiDatasetKey =
	| "revenue"
	| "expenses"
	| "profit"
	| "collections"
	| "receivables"
	| "payables"
	| "profitability-trend"
	| "collections-trend"
	| "expenses-by-account"
	| "revenue-by-customer"
	| "revenue-by-branch"
	| `account:${string}`

type CompanyBiGridItem = {
	i: string
	x: number
	y: number
	w: number
	h: number
}

/** JSON shape stored in historical company dashboard definitions. */
export type CompanyBiDefinition = {
	widgets: {
		id: string
		title: string
		datasetKey: CompanyBiDatasetKey
		visualization: "metric" | "bar" | "line" | "area" | "donut" | "table"
	}[]
	layouts: {
		lg: CompanyBiGridItem[]
		md?: CompanyBiGridItem[] | undefined
		sm?: CompanyBiGridItem[] | undefined
	}
}
