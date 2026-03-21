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
			<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-800">
				In Stock
			</span>
		)
	}

	if (status === "Out of Stock") {
		return (
			<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-800">
				Out of Stock
			</span>
		)
	}

	return (
		<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-800">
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
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Product
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Property Code
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Category
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Warehouse
						</th>
						<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
							Quantity
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Status
						</th>
						<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
							Date Added
						</th>
						<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
							Actions
						</th>
					</tr>
				</thead>
				<tbody className="bg-white divide-y divide-gray-200">
					{rows.slice((page - 1) * perPage, page * perPage).map(item => (
						<tr key={item.id}>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.product}</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
								{item.propertyCode}
							</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.category}</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
								{item.warehouse}
							</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">
								{item.quantity}
							</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
								<InventoryStatusBadge status={item.status} />
							</td>
							<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.dateAdded}</td>
							<td className="px-6 py-4 whitespace-nowrap text-center">
								<div className="flex items-center justify-center gap-2">
									<button className="p-2 rounded-full border text-blue-600">👁️</button>
									<button
										type="button"
										onClick={() => onEdit(item)}
										className="p-2 rounded-full border text-gray-600"
									>
										✏️
									</button>
									<button
										type="button"
										onClick={() => onDelete(item.id)}
										className="p-2 rounded-full border text-red-600"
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
