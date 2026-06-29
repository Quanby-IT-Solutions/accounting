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
			<span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">
				In Stock
			</span>
		)
	}

	if (status === "Out of Stock") {
		return (
			<span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">
				Out of Stock
			</span>
		)
	}

	return (
		<span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800">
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
		<div className="overflow-x-auto">
			<table className="min-w-full divide-y divide-gray-200">
				<thead className="bg-gray-50">
					<tr>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Product
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Property Code
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Category
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Warehouse
						</th>
						<th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
							Quantity
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Status
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
							Date Added
						</th>
						<th className="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-gray-500">
							Actions
						</th>
					</tr>
				</thead>
				<tbody className="bg-background divide-y divide-gray-200">
					{rows.slice((page - 1) * perPage, page * perPage).map(item => (
						<tr key={item.id}>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">{item.product}</td>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">
								{item.propertyCode}
							</td>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">{item.category}</td>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">
								{item.warehouse}
							</td>
							<td className="whitespace-nowrap px-6 py-4 text-right text-sm text-gray-700">
								{item.quantity}
							</td>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">
								<InventoryStatusBadge status={item.status} />
							</td>
							<td className="whitespace-nowrap px-6 py-4 text-sm text-gray-700">
								{item.dateAdded}
							</td>
							<td className="whitespace-nowrap px-6 py-4 text-center">
								<div className="flex items-center justify-center gap-2">
									<button className="rounded-full border p-2 text-blue-600">👁️</button>
									<button
										type="button"
										onClick={() => onEdit(item)}
										className="rounded-full border p-2 text-gray-600"
									>
										✏️
									</button>
									<button
										type="button"
										onClick={() => onDelete(item.id)}
										className="rounded-full border p-2 text-red-600"
									>
										🗑️
									</button>
								</div>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}
