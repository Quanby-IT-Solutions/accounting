import {
	COMPANY_BI_DATASETS,
	type CompanyBiDataset,
	type CompanyBiDatasetKey,
	type CompanyBiFilters,
	type CompanyBiRecordsQuery,
	type CompanyBiRecordsResponse,
	type CompanyBiSnapshot,
} from "@repo/contracts/company-bi"

type Posting = {
	id: string
	date: string
	kind: "revenue" | "expense" | "collection" | "receivables" | "payables"
	amount: number // Integer centavos: fixture totals and drilldowns use the same postings.
	branchId: number
	party: string | null
	group: string
	label: string
	reference: string
	description: string
}

const DAY = 86_400_000
const now = "2026-11-05T01:00:00.000Z"
const decimal = (centavos: number) => (centavos / 100).toFixed(2)
const branches = [
	{ id: 1, name: "Legazpi main office" },
	{ id: 2, name: "Naga branch" },
]
const customers = [
	"Mayon Retail Group",
	"Bicol Professional Services",
	"Coastal Trading",
	"Unassigned",
]
const postings: Posting[] = []

for (const year of [2025, 2026]) {
	for (let month = 1; month <= 12; month++) {
		for (let index = 0; index < 4; index++) {
			const date = `${year}-${String(month).padStart(2, "0")}-${String(3 + index * 7).padStart(2, "0")}`
			if (date > now.slice(0, 10)) continue
			const branchId = index % 2 === 0 ? 1 : 2
			const party = customers[index]!
			const group = index === 3 ? "unassigned" : `customer:${index + 1}`
			const sale = (31_000 + month * 2_300 + index * 4_800) * (year === 2025 ? 80 : 100)
			const common = { date, branchId, party, group, label: party }
			postings.push({
				...common,
				id: `sale-${year}-${month}-${index}`,
				kind: "revenue",
				amount: sale,
				reference: `SAMPLE-SI-${year}${String(month).padStart(2, "0")}-${index + 1}`,
				description: "Sample posted service income",
			})
			postings.push({
				...common,
				id: `collection-${year}-${month}-${index}`,
				kind: "collection",
				amount: Math.round(sale * 0.82),
				reference: `SAMPLE-CR-${year}${String(month).padStart(2, "0")}-${index + 1}`,
				description: "Sample customer receipt, including collections from older invoices",
			})
			const accounts = [
				["5000", "Cost of sales", 20_500 + month * 900],
				["6100", "Salaries and benefits", 24_500],
				["6200", "Rent and utilities", 15_000],
				["6300", "Operating expenses", 9_200 + month * 300],
			] as const
			const [code, label, amount] = accounts[index]!
			postings.push({
				...common,
				id: `expense-${year}-${month}-${index}`,
				kind: "expense",
				amount: amount * (year === 2025 ? 90 : 100),
				group: `account:${code}`,
				label,
				party: index === 1 ? "Sample payroll" : "Sample supplier",
				reference: `SAMPLE-JE-${year}${String(month).padStart(2, "0")}-${index + 1}`,
				description: `Sample posted ${label.toLowerCase()}`,
			})
		}
	}
}

// Signed cases: a partial sales return, one negative payment reversal, an expense
// credit, and a debit-balance payable. These never modify real accounting data.
postings.push(
	{
		id: "return",
		date: "2026-10-20",
		kind: "revenue",
		amount: -840_000,
		branchId: 1,
		party: customers[0]!,
		group: "customer:1",
		label: customers[0]!,
		reference: "SAMPLE-CN-0042",
		description: "Sample partial return · contra-income debit",
	},
	{
		id: "refund",
		date: "2026-10-21",
		kind: "collection",
		amount: -420_000,
		branchId: 1,
		party: customers[0]!,
		group: "customer:1",
		label: customers[0]!,
		reference: "SAMPLE-RF-0018",
		description: "Sample negative payment reversal · counted once",
	},
	{
		id: "credit",
		date: "2026-10-24",
		kind: "expense",
		amount: -95_000,
		branchId: 2,
		party: "Sample supplier",
		group: "account:6400",
		label: "Supplier credit adjustment",
		reference: "SAMPLE-JE-0188",
		description: "Sample expense credit · signed chart fallback",
	},
	{
		id: "ar-1",
		date: "2025-12-31",
		kind: "receivables",
		amount: 7_800_000,
		branchId: 1,
		party: customers[0]!,
		group: "total",
		label: "Current net receivables",
		reference: "SAMPLE-OPEN-AR",
		description: "Sample opening receivables control balance",
	},
	{
		id: "ar-2",
		date: "2026-11-03",
		kind: "receivables",
		amount: -1_650_000,
		branchId: 1,
		party: customers[0]!,
		group: "total",
		label: "Current net receivables",
		reference: "SAMPLE-CR-0214",
		description: "Sample credit to account 1100",
	},
	{
		id: "ar-3",
		date: "2026-11-04",
		kind: "receivables",
		amount: 3_250_000,
		branchId: 2,
		party: customers[1]!,
		group: "total",
		label: "Current net receivables",
		reference: "SAMPLE-SI-0232",
		description: "Sample debit to account 1100",
	},
	{
		id: "ap-1",
		date: "2026-09-30",
		kind: "payables",
		amount: 2_800_000,
		branchId: 1,
		party: "Sample supplier",
		group: "total",
		label: "Current net payables",
		reference: "SAMPLE-PI-0091",
		description: "Sample credit to account 2110",
	},
	{
		id: "ap-2",
		date: "2026-11-04",
		kind: "payables",
		amount: -3_420_000,
		branchId: 1,
		party: "Sample supplier",
		group: "total",
		label: "Current net payables",
		reference: "SAMPLE-PV-0064",
		description: "Sample debit to account 2110 · supplier advance",
	},
	{
		id: "ap-3",
		date: "2026-11-04",
		kind: "payables",
		amount: 450_000,
		branchId: 2,
		party: "Sample supplier",
		group: "total",
		label: "Current net payables",
		reference: "SAMPLE-PI-0097",
		description: "Sample credit to account 2110",
	}
)

function bucket(date: string, grouping: CompanyBiFilters["granularity"]) {
	if (grouping === "month") return `${date.slice(0, 7)}-01`
	if (grouping === "day") return date
	const day = new Date(`${date}T00:00:00Z`)
	day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
	return day.toISOString().slice(0, 10)
}

function bucketKeys(filters: CompanyBiFilters) {
	const values = new Set<string>()
	for (
		let date = Date.parse(`${filters.dateFrom}T00:00:00Z`), count = 0;
		date <= Date.parse(`${filters.dateTo}T00:00:00Z`) && count < 36_600;
		date += DAY, count++
	)
		values.add(bucket(new Date(date).toISOString().slice(0, 10), filters.granularity))
	return [...values]
}

function inBranch(posting: Posting, filters: CompanyBiFilters) {
	return filters.branchId === undefined || posting.branchId === filters.branchId
}
function selected(filters: CompanyBiFilters, allDates = false) {
	return postings.filter(
		posting =>
			inBranch(posting, filters) &&
			(allDates || (posting.date >= filters.dateFrom && posting.date <= filters.dateTo))
	)
}
function sum(rows: Posting[], kind: Posting["kind"]) {
	return rows.filter(row => row.kind === kind).reduce((total, row) => total + row.amount, 0)
}
function previousFilters(filters: CompanyBiFilters) {
	const start = Date.parse(`${filters.dateFrom}T00:00:00Z`)
	const days = (Date.parse(`${filters.dateTo}T00:00:00Z`) - start) / DAY + 1
	return {
		...filters,
		dateFrom: new Date(start - days * DAY).toISOString().slice(0, 10),
		dateTo: new Date(start - DAY).toISOString().slice(0, 10),
	}
}
function distribution(rows: Posting[], dimension: "group" | "branch") {
	const groups = new Map<string, { key: string; label: string; amount: number }>()
	for (const row of rows) {
		const key = dimension === "branch" ? `branch:${row.branchId}` : row.group
		const label =
			dimension === "branch" ? branches.find(branch => branch.id === row.branchId)!.name : row.label
		const previous = groups.get(key)
		groups.set(key, { key, label, amount: (previous?.amount ?? 0) + row.amount })
	}
	return [...groups.values()]
		.sort((a, b) => b.amount - a.amount)
		.map(row => ({ key: row.key, label: row.label, values: { value: decimal(row.amount) } }))
}

export type BiPreviewDataState = "ready" | "zero" | "unavailable" | "error" | "loading"

const previewAccounts = [
	{
		id: 1,
		code: "4000",
		name: "Sales Revenue",
		type: "income",
		normalBalance: "credit",
		kind: "revenue",
	},
	{
		id: 2,
		code: "5000",
		name: "Cost of sales",
		type: "expense",
		normalBalance: "debit",
		kind: "expense",
	},
	{
		id: 3,
		code: "6100",
		name: "Salaries and benefits",
		type: "expense",
		normalBalance: "debit",
		kind: "expense",
	},
	{
		id: 4,
		code: "6200",
		name: "Rent and utilities",
		type: "expense",
		normalBalance: "debit",
		kind: "expense",
	},
	{
		id: 5,
		code: "6300",
		name: "Operating expenses",
		type: "expense",
		normalBalance: "debit",
		kind: "expense",
	},
	{
		id: 6,
		code: "1100",
		name: "Accounts Receivable",
		type: "asset",
		normalBalance: "debit",
		kind: "receivables",
	},
	{
		id: 7,
		code: "2110",
		name: "Accounts Payable",
		type: "liability",
		normalBalance: "credit",
		kind: "payables",
	},
] as const
const matchesAccount = (row: Posting, account: (typeof previewAccounts)[number]) =>
	row.kind === account.kind &&
	(account.kind !== "expense" || row.group === `account:${account.code}`)

/** Deterministic sample ledger: every chart and records modal reconciles to these same postings. */
export function companyBiPreviewSnapshot(
	filters: CompanyBiFilters,
	state: BiPreviewDataState = "ready"
): CompanyBiSnapshot {
	const rows = state === "zero" ? [] : selected(filters)
	const prior = state === "zero" ? [] : selected(previousFilters(filters))
	const current = state === "zero" ? [] : selected(filters, true)
	const revenue = sum(rows, "revenue"),
		expenses = sum(rows, "expense"),
		collections = sum(rows, "collection")
	const previousRevenue = sum(prior, "revenue"),
		previousExpenses = sum(prior, "expense")
	const totals = {
		revenue,
		expenses,
		profit: revenue - expenses,
		collections,
		receivables: sum(current, "receivables"),
		payables: sum(current, "payables"),
	}
	const previous = {
		revenue: previousRevenue,
		expenses: previousExpenses,
		profit: previousRevenue - previousExpenses,
		collections: sum(prior, "collection"),
	}
	const trends = bucketKeys(filters).map(key => {
		const group = rows.filter(row => bucket(row.date, filters.granularity) === key)
		const revenue = sum(group, "revenue"),
			expenses = sum(group, "expense")
		return {
			key,
			label: key,
			values: {
				revenue: decimal(revenue),
				expenses: decimal(expenses),
				profit: decimal(revenue - expenses),
			},
		}
	})
	const datasetRows: Partial<Record<CompanyBiDatasetKey, CompanyBiDataset["rows"]>> = {
		"profitability-trend": trends,
		"collections-trend": bucketKeys(filters).map(key => ({
			key,
			label: key,
			values: {
				collections: decimal(
					sum(
						rows.filter(row => bucket(row.date, filters.granularity) === key),
						"collection"
					)
				),
			},
		})),
		"expenses-by-account": distribution(
			rows.filter(row => row.kind === "expense"),
			"group"
		),
		"revenue-by-customer": distribution(
			rows.filter(row => row.kind === "revenue"),
			"group"
		),
		"revenue-by-branch": distribution(
			rows.filter(row => row.kind === "revenue"),
			"branch"
		),
	}
	const datasets: CompanyBiDataset[] = COMPANY_BI_DATASETS.map(catalog => {
		const key = catalog.key
		const baseKey =
			key === "profitability-trend"
				? "profit"
				: key === "collections-trend"
					? "collections"
					: key === "expenses-by-account"
						? "expenses"
						: key === "revenue-by-customer" || key === "revenue-by-branch"
							? "revenue"
							: key
		const total = totals[baseKey]
		const relevant = (catalog.current ? current : rows).filter(row =>
			baseKey === "profit"
				? row.kind === "revenue" || row.kind === "expense"
				: row.kind ===
					(baseKey === "expenses" ? "expense" : baseKey === "collections" ? "collection" : baseKey)
		)
		const comparison =
			!catalog.current && key in previous
				? {
						previous: decimal(previous[key as keyof typeof previous]),
						change: decimal(total - previous[key as keyof typeof previous]),
						percent:
							previous[key as keyof typeof previous] === 0
								? null
								: Number(
										(
											((total - previous[key as keyof typeof previous]) /
												Math.abs(previous[key as keyof typeof previous])) *
											100
										).toFixed(4)
									),
					}
				: null
		const unavailable =
			state === "unavailable" &&
			["expenses", "profit", "profitability-trend", "expenses-by-account"].includes(key)
		return {
			key,
			label: catalog.label,
			current: catalog.current,
			status: unavailable ? "unavailable" : relevant.length ? "ready" : "empty",
			detail: unavailable
				? "Sample unavailable source: expense postings need a company account mapping. No zero has been substituted."
				: `SAMPLE DATA · ${catalog.description}`,
			total: unavailable ? null : decimal(total),
			comparison: unavailable ? null : comparison,
			series: unavailable
				? []
				: key === "profitability-trend"
					? [
							{ key: "revenue", label: "Revenue" },
							{ key: "expenses", label: "Expenses" },
							{ key: "profit", label: "Net profit" },
						]
					: [{ key: key === "collections-trend" ? "collections" : "value", label: catalog.label }],
			rows: unavailable
				? []
				: (datasetRows[key] ?? [
						{ key: "total", label: catalog.label, values: { value: decimal(total) } },
					]),
		} satisfies CompanyBiDataset
	})
	for (const account of previewAccounts) {
		const activity = rows.filter(row => matchesAccount(row, account))
		const total = activity.reduce((value, row) => value + row.amount, 0)
		const unavailable = state === "unavailable" && account.kind === "expense"
		datasets.push({
			key: `account:${account.id}`,
			label: `${account.code} - ${account.name}`,
			account: { ...account, active: true, posting: true },
			current: false,
			status: unavailable ? "unavailable" : activity.length ? "ready" : "empty",
			detail: `SAMPLE DATA · Books / General Ledger: ${account.code} - ${account.name}. ${account.normalBalance === "debit" ? "Debits less credits" : "Credits less debits"}. Selected-period movement, not closing balance.`,
			total: unavailable ? null : decimal(total),
			comparison: null,
			series: [{ key: "value", label: "Net movement" }],
			rows: unavailable
				? []
				: bucketKeys(filters).map(key => ({
						key,
						label: key,
						values: {
							value: decimal(
								activity
									.filter(row => bucket(row.date, filters.granularity) === key)
									.reduce((value, row) => value + row.amount, 0)
							),
						},
					})),
		})
	}
	return { generatedAt: now, filters, branches, datasets }
}

export function companyBiPreviewRecords(
	input: CompanyBiRecordsQuery,
	state: BiPreviewDataState
): CompanyBiRecordsResponse {
	const key = input.datasetKey
	const account = previewAccounts.find(item => key === `account:${item.id}`)
	const current = key === "receivables" || key === "payables"
	const series = input.seriesKey ?? (key === "profitability-trend" ? "profit" : "value")
	const kind =
		key === "profitability-trend"
			? series
			: key === "collections-trend"
				? "collections"
				: key === "expenses-by-account"
					? "expenses"
					: key === "revenue-by-customer" || key === "revenue-by-branch"
						? "revenue"
						: key
	let rows =
		state === "zero"
			? []
			: selected(input, current).filter(row =>
					account
						? matchesAccount(row, account)
						: kind === "profit"
							? row.kind === "revenue" || row.kind === "expense"
							: row.kind ===
								(kind === "expenses" ? "expense" : kind === "collections" ? "collection" : kind)
				)
	if (input.bucketKey && input.bucketKey !== "total")
		rows = rows.filter(row =>
			key.endsWith("-trend") || account
				? bucket(row.date, input.granularity) === input.bucketKey
				: key === "revenue-by-branch"
					? `branch:${row.branchId}` === input.bucketKey
					: row.group === input.bucketKey
		)
	const amount = (row: Posting) =>
		kind === "profit" && row.kind === "expense" ? -row.amount : row.amount
	const total = rows.reduce((total, row) => total + amount(row), 0)
	rows.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
	return {
		datasetKey: key,
		label: `Sample records · ${account?.name ?? COMPANY_BI_DATASETS.find(dataset => dataset.key === key)?.label ?? "Account"}`,
		total: rows.length,
		aggregateTotal: decimal(total),
		page: input.page,
		pageSize: input.pageSize,
		rows: rows.slice((input.page - 1) * input.pageSize, input.page * input.pageSize).map(row => ({
			id: row.id,
			date: `${row.date}T02:00:00.000Z`,
			reference: row.reference,
			description: row.description,
			party: row.party,
			amount: decimal(amount(row)),
			sourceHref: null,
		})),
	}
}
