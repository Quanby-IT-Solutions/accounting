"use client"

import type { CompanyBiDataset } from "@repo/contracts/company-bi"

import { biSelectedAllocation } from "../lib/company-bi-chart-template"
import { OverviewChart } from "./bi-financial-overview"

export function BiSelectedAccountAllocation({
	accounts,
	dateTo,
}: {
	accounts: CompanyBiDataset[]
	dateTo: string
}) {
	const types = [...new Set(accounts.map(item => item.account!.type))].sort()
	return (
		<>
			{types.map(type => {
				const allocation = biSelectedAllocation(accounts, type)
				const balance = ["asset", "liability", "equity"].includes(type)
				return (
					<div key={type} className="min-w-0 [&>article]:h-full">
						<OverviewChart
							title={`Selected ${type.replaceAll("_", " ")} accounts · ${balance ? `balances through ${dateTo}` : "period movement"}`}
							visualization={
								type === "asset" && allocation.rows.length > 1 && allocation.rows.length <= 6
									? "donut"
									: "bar"
							}
							rows={allocation.rows}
							unavailable={allocation.unavailable}
							series={[{ key: "value", label: balance ? "Closing balance" : "Net movement" }]}
						/>
					</div>
				)
			})}
		</>
	)
}
