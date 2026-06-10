import type { ChangeEvent } from "react"

type InventoryItemsToolbarProps = {
	search: string
	onSearchChange: (value: string) => void
	onCreate: () => void
}

export function InventoryItemsToolbar({
	search,
	onSearchChange,
	onCreate,
}: InventoryItemsToolbarProps) {
	return (
		<div className="mb-4 flex items-center justify-between">
			<div className="flex items-center gap-2">
				<select className="rounded-md border px-3 py-2 text-sm">
					<option>Warehouse</option>
					<option>Not Assigned</option>
				</select>
				<input
					value={search}
					onChange={(event: ChangeEvent<HTMLInputElement>) => onSearchChange(event.target.value)}
					placeholder="Search items..."
					className="ml-2 rounded-md border px-3 py-2 text-sm"
				/>
				<button className="ml-2 rounded-md border px-3 py-2">⟳</button>
			</div>
			<div>
				<button type="button" onClick={onCreate} className="rounded-md border px-3 py-1">
					Create Item
				</button>
			</div>
		</div>
	)
}
