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
}

export function MyItemsFilters({
	search,
	onSearchChange,
	statusFilter,
	onStatusFilterChange,
	expiryFilter,
	onExpiryFilterChange,
	expiryStats,
}: MyItemsFiltersProps) {
	return (
		<>
			<div className="grid gap-2 md:grid-cols-5">
				<input
					value={search}
					onChange={event => onSearchChange(event.target.value)}
					placeholder="Search RIS, stock no, description, barcode"
					className="rounded-md border px-3 py-2 text-sm md:col-span-3"
				/>
				<select
					value={statusFilter}
					onChange={event =>
						onStatusFilterChange(event.target.value as "All" | "Issued" | "Returned")
					}
					className="rounded-md border px-3 py-2 text-sm"
				>
					<option value="All">All Status</option>
					<option value="Issued">Issued</option>
					<option value="Returned">Returned</option>
				</select>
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

			<div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
				{expiryStats.expired > 0 || expiryStats.nearExpiry > 0 ? (
					<p>
						Expiry Alert: <strong>{expiryStats.expired}</strong> expired and{" "}
						<strong>{expiryStats.nearExpiry}</strong> near-expiry issued item(s). Review the
						`Action Needed` column for return/disposal guidance.
					</p>
				) : (
					<p>No expiry alerts right now. Continue monitoring your issued items.</p>
				)}
			</div>
		</>
	)
}
