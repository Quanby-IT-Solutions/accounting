import { StepperTabs } from "@/core/components/ui/stepper-tabs"

import type { ExpiryRisk } from "../types"

type MyItemsFiltersProps = {
	search: string
	onSearchChange: (value: string) => void
	statusFilter: "All" | "Issued" | "Returned"
	onStatusFilterChange: (value: "All" | "Issued" | "Returned") => void
	expiryFilter: "All" | ExpiryRisk
	onExpiryFilterChange: (value: "All" | ExpiryRisk) => void
	expiryStats: {
		expired: number
		nearExpiry: number
	}
	statusCounts: {
		all: number
		issued: number
		returned: number
	}
}

export function MyItemsFilters({
	search,
	onSearchChange,
	statusFilter,
	onStatusFilterChange,
	expiryFilter,
	onExpiryFilterChange,
	expiryStats,
	statusCounts,
}: MyItemsFiltersProps) {
	return (
		<>
			<div>
				<StepperTabs
					value={statusFilter}
					onValueChange={value => onStatusFilterChange(value as "All" | "Issued" | "Returned")}
					items={[
						{ value: "All", label: "All", count: statusCounts.all },
						{ value: "Issued", label: "Issued", count: statusCounts.issued },
						{ value: "Returned", label: "Returned", count: statusCounts.returned },
					]}
				/>
			</div>
			<div className="mt-3 grid gap-2 md:grid-cols-5">
				<input
					value={search}
					onChange={event => onSearchChange(event.target.value)}
					placeholder="Search RIS, stock no, description, barcode"
					className="rounded-md border px-3 py-2 text-sm md:col-span-3"
				/>
				<div className="text-muted-foreground text-xs md:flex md:items-center md:justify-end">
					Showing: <span className="text-foreground ml-1 font-medium">{statusFilter}</span>
				</div>
				<select
					value={expiryFilter}
					onChange={event => onExpiryFilterChange(event.target.value as "All" | ExpiryRisk)}
					className="rounded-md border px-3 py-2 text-sm"
				>
					<option value="All">All Expiry</option>
					<option value="Expired">Expired</option>
					<option value="Near Expiry">Near Expiry</option>
					<option value="Healthy">Healthy</option>
					<option value="No Expiry">No Expiry</option>
				</select>
			</div>

			<div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
				{expiryStats.expired > 0 || expiryStats.nearExpiry > 0 ? (
					<p>
						Expiry Alert: <strong>{expiryStats.expired}</strong> expired and{" "}
						<strong>{expiryStats.nearExpiry}</strong> near-expiry issued item(s). Review the `Action
						Needed` column for return/disposal guidance.
					</p>
				) : (
					<p>No expiry alerts right now. Continue monitoring your issued items.</p>
				)}
			</div>
		</>
	)
}
