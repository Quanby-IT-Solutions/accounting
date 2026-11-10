"use client"

import { useState } from "react"

import type { CompanyBiDataset, CompanyBiVisualization } from "@repo/contracts/company-bi"

import { Input } from "@/core/components/ui/input"

import { biBalanceSum, biCashTrend, biCents, biDecimal } from "../lib/company-bi-financials"
import { BiAnalyticsCard } from "./bi-analytics-card"
import styles from "./bi-financial-overview.module.css"
import { biMoney, type BiRecordSelection } from "./bi-widget-view"

export function OverviewChart({
	title,
	rows,
	series,
	unavailable = false,
	visualization = "donut",
}: {
	title: string
	rows: CompanyBiDataset["rows"]
	series: CompanyBiDataset["series"]
	unavailable?: boolean
	visualization?: CompanyBiVisualization
}) {
	const dataset: CompanyBiDataset = {
		key:
			visualization === "donut" ||
			["Assets", "Liabilities", "Closing balance", "Net movement"].includes(series[0]?.label ?? "")
				? "expenses-by-account"
				: "profitability-trend",
		label: title,
		detail:
			series[0]?.label === "Closing balance" ||
			["Assets", "Liabilities"].includes(series[0]?.label ?? "")
				? "Closing ledger balances through the selected end date, for the displayed accounts and branch. Negative balances use bars instead of pie slices."
				: "Posted ledger movements for the selected period, accounts and branch. Values are in PHP; negative allocation values use bars instead of pie slices.",
		status: unavailable
			? "unavailable"
			: rows.some(row => Object.values(row.values).some(value => biCents(value) !== 0n))
				? "ready"
				: "empty",
		rows,
		series,
		total: null,
		comparison: null,
		current: false,
	}
	if (unavailable)
		dataset.detail =
			"Complete the account mappings and resolve invalid ledger amounts to view this summary."
	return (
		<BiAnalyticsCard
			widget={{ id: title, title, datasetKey: dataset.key, visualization }}
			dataset={dataset}
		/>
	)
}

export function BiFinancialOverview({
	datasets,
	dateTo,
	loading,
	onRecords,
}: {
	datasets: CompanyBiDataset[]
	dateTo: string
	loading: boolean
	onRecords: (selection: BiRecordSelection) => void
}) {
	const [search, setSearch] = useState("")
	const [type, setType] = useState("all")
	const [cashIds, setCashIds] = useState<string[]>([])
	const accounts = datasets.filter(item => item.account)
	const cash = accounts.filter(
		item =>
			cashIds.includes(item.key) &&
			item.account?.type === "asset" &&
			item.account.normalBalance === "debit"
	)
	const cashReady =
		cash.length > 0 &&
		cash.every(
			item =>
				typeof item.balances?.debits === "string" &&
				typeof item.balances.credits === "string" &&
				typeof item.balances.closing === "string"
		)
	const inflow = cashReady ? biBalanceSum(cash, "debits") : null
	const outflow = cashReady ? biBalanceSum(cash, "credits") : null
	const net =
		inflow !== null && outflow !== null ? biDecimal(biCents(inflow) - biCents(outflow)) : null
	const filtered = accounts.filter(
		item =>
			(type === "all" || item.account!.type === type) &&
			item.label.toLowerCase().includes(search.toLowerCase())
	)
	function allocation(type: string) {
		return accounts
			.filter(item => item.account?.type === type)
			.map(item => ({
				key: item.key,
				label: item.label,
				values: {
					value:
						typeof item.balances?.closing !== "string"
							? "0"
							: biDecimal(
									biCents(item.balances.closing) *
										(item.account!.normalBalance === (type === "asset" ? "debit" : "credit")
											? 1n
											: -1n)
								),
				},
			}))
	}
	return (
		<section
			className={styles.section}
			aria-labelledby="financial-position-heading"
			aria-busy={loading}
		>
			<div>
				<h2 id="financial-position-heading">All-account financial overview</h2>
				<p>Balances through {dateTo} · Posted ledger entries · Current branch filter</p>
			</div>
			{loading ? (
				<p role="status">Loading account balances…</p>
			) : accounts.length === 0 ? (
				<p>No company accounts available. Refresh or check your Chart of Accounts.</p>
			) : (
				<>
					<div className={styles.metrics}>
						{[
							["Total assets", biBalanceSum(accounts, "closing", "asset")],
							["Total liabilities", biBalanceSum(accounts, "closing", "liability")],
							["Selected cash balance", cashReady ? biBalanceSum(cash, "closing") : null],
							["Net cash movement", net],
						].map(([label, value]) => (
							<article key={label}>
								<span>{label}</span>
								<strong>{biMoney(value)}</strong>
								<small>
									{label === "Net cash movement" ? "Selected period" : "Closing balance"}
								</small>
							</article>
						))}
					</div>
					<div className={styles.charts}>
						<OverviewChart
							title="Asset allocation"
							visualization={
								allocation("asset").length > 1 && allocation("asset").length <= 6 ? "donut" : "bar"
							}
							rows={allocation("asset")}
							series={[{ key: "value", label: "Assets" }]}
							unavailable={biBalanceSum(accounts, "closing", "asset") === null}
						/>
						<OverviewChart
							title="Liability allocation"
							visualization="bar"
							rows={allocation("liability")}
							series={[{ key: "value", label: "Liabilities" }]}
							unavailable={biBalanceSum(accounts, "closing", "liability") === null}
						/>
					</div>
					<details className={styles.cashSetup} open={cash.length === 0 ? true : undefined}>
						<summary>Cash accounts ({cash.length} selected)</summary>
						<p>
							Select the cash and bank asset accounts to include. This view uses your selection for
							this session.
						</p>
						<div className={styles.cashOptions}>
							{accounts
								.filter(
									item => item.account?.type === "asset" && item.account.normalBalance === "debit"
								)
								.map(item => (
									<label key={item.key}>
										<input
											type="checkbox"
											checked={cashIds.includes(item.key)}
											onChange={event =>
												setCashIds(ids =>
													event.target.checked
														? [...ids, item.key]
														: ids.filter(id => id !== item.key)
												)
											}
										/>
										{item.label}
									</label>
								))}
						</div>
					</details>
					{cash.length > 0 && (
						<>
							<div className={styles.metrics}>
								<article>
									<span>Cash debits / inflows</span>
									<strong>{biMoney(inflow)}</strong>
								</article>
								<article>
									<span>Cash credits / outflows</span>
									<strong>{biMoney(outflow)}</strong>
								</article>
							</div>
							<OverviewChart
								title="Cash movement over time"
								visualization="bar"
								rows={biCashTrend(cash)}
								series={[
									{ key: "inflow", label: "Inflows" },
									{ key: "outflow", label: "Outflows" },
									{ key: "net", label: "Net movement" },
								]}
								unavailable={!cashReady}
							/>
						</>
					)}
					<p>
						Cash movements include transfers between selected accounts in gross inflows and
						outflows; transfers cancel in net movement. This view does not classify operating,
						investing or financing cash flows. Negative allocation balances use a bar chart.
					</p>
					<div className={styles.tableTools}>
						<h3>All accounts ({filtered.length})</h3>
						<Input
							aria-label="Search all accounts"
							placeholder="Search account code or name…"
							value={search}
							onChange={event => setSearch(event.target.value)}
						/>
						<select
							aria-label="Filter account type"
							value={type}
							onChange={event => setType(event.target.value)}
						>
							<option value="all">All account types</option>
							{[...new Set(accounts.map(item => item.account!.type))].sort().map(value => (
								<option key={value} value={value}>
									{value.replaceAll("_", " ")}
								</option>
							))}
						</select>
					</div>
					<div className={styles.tableScroll}>
						<table>
							<caption>
								Opening and closing balances follow each account’s normal balance. Debits, credits
								and movement cover the selected period. Includes inactive and non-posting accounts;
								direct postings only.
							</caption>
							<thead>
								<tr>
									{[
										"Account",
										"Type",
										"Normal balance",
										"Opening",
										"Debits",
										"Credits",
										"Net movement",
										"Closing",
									].map(label => (
										<th key={label} scope="col">
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{filtered.map(item => (
									<tr key={item.key}>
										<th scope="row">
											<button type="button" onClick={() => onRecords({ datasetKey: item.key })}>
												{item.label}
											</button>
											{!item.account!.active && <small>Inactive</small>}
											{!item.account!.posting && <small>Non-posting</small>}
										</th>
										<td>{item.account!.type.replaceAll("_", " ")}</td>
										<td>{item.account!.normalBalance}</td>
										<td>{biMoney(item.balances?.opening)}</td>
										<td>{biMoney(item.balances?.debits)}</td>
										<td>{biMoney(item.balances?.credits)}</td>
										<td>{biMoney(item.total)}</td>
										<td>{biMoney(item.balances?.closing)}</td>
									</tr>
								))}
							</tbody>
						</table>
						{filtered.length === 0 && <p>No accounts match your search.</p>}
					</div>
					<p>
						Missing balances indicate unavailable data. Resolve ledger mappings before relying on
						aggregate totals. Account links open the selected period’s underlying records.
					</p>
				</>
			)}
		</section>
	)
}
