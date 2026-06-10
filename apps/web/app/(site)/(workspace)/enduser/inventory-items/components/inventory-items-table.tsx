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
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Product
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Property Code
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Category
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Warehouse
						</th>
						<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase">
							Quantity
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Status
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
							Date Added
						</th>
						<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase">
							Actions
						</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-gray-200 bg-white">
					{rows.slice((page - 1) * perPage, page * perPage).map(item => (
						<tr key={item.id}>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">{item.product}</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
								{item.propertyCode}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">{item.category}</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
								{item.warehouse}
							</td>
							<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700">
								{item.quantity}
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
								<InventoryStatusBadge status={item.status} />
							</td>
							<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
								{item.dateAdded}
							</td>
							<td className="px-6 py-4 text-center whitespace-nowrap">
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
