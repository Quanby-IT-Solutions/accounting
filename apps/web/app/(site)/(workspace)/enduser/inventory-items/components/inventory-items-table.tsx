import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"

import type { Inventory, InventoryStatus } from "../types"

type InventoryItemsTableProps = {
	rows: Inventory[]
	page: number
	perPage: number
	onEdit: (item: Inventory) => void
	onDelete: (id: string) => void
}

function InventoryStatusBadge({ status }: { status: InventoryStatus | undefined }) {
	if (status === "In Stock") {
		return (
			<span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-950/40 dark:text-green-300">
				In Stock
			</span>
		)
	}

	if (status === "Out of Stock") {
		return (
			<span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">
				Out of Stock
			</span>
		)
	}

	return (
		<span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300">
			Low Stock
		</span>
	)
}

export function InventoryItemsTable({
	rows,
	page,
	perPage,
	onEdit,
	onDelete,
}: InventoryItemsTableProps) {
	return (
		<RecordTableViewport className="">
			<table className="dark:divide-border min-w-full divide-y divide-gray-200">
				<thead className="dark:bg-muted/35 bg-gray-50">
					<tr>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Product
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Property Code
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Category
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Warehouse
						</th>
						<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Quantity
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Status
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Date Added
						</th>
						<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
							Actions
						</th>
					</tr>
				</thead>
				<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
					{rows.slice((page - 1) * perPage, page * perPage).map(item => (
						<tr key={item.id}>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.product}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.propertyCode}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.category}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.warehouse}
							</td>
							<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.quantity}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								<InventoryStatusBadge status={item.status} />
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
								{item.dateAdded}
							</td>
							<td className="px-6 py-4 text-center whitespace-nowrap">
								<div className="flex items-center justify-center gap-2">
									<button className="rounded-full border p-2 text-blue-600 dark:text-blue-400">
										👁️
									</button>
									<button
										type="button"
										onClick={() => onEdit(item)}
										className="rounded-full border p-2 text-gray-600 dark:text-slate-300"
									>
										✏️
									</button>
									<button
										type="button"
										onClick={() => onDelete(item.id)}
										className="rounded-full border p-2 text-red-600 dark:text-red-400"
									>
										🗑️
									</button>
								</div>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}
