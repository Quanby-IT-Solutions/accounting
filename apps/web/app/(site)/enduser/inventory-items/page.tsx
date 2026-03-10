"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Inventory = {
	id: string
	product: string
	propertyCode?: string
	category?: string
	warehouse?: string
	quantity: number
	status?: "In Stock" | "Out of Stock" | "Low Stock"
	dateAdded?: string
}

const MOCK_INVENTORY: Inventory[] = [
	{ id: "1", product: "CCTV", propertyCode: "CCTra1", category: "CCTV", warehouse: "Not Assigned", quantity: 10, status: "In Stock", dateAdded: "02/13/26, 09:54 AM" },
	{ id: "2", product: "CCTV", propertyCode: "CCTs0p", category: "CCTV", warehouse: "Not Assigned", quantity: 0, status: "Out of Stock", dateAdded: "02/13/26, 09:54 AM" },
	{ id: "3", product: "Gaming Chair", propertyCode: "GAMcpi", category: "Gaming Chair", warehouse: "Not Assigned", quantity: 5, status: "In Stock", dateAdded: "02/13/26, 09:54 AM" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Inventory Items" description="Browse and check available inventory items.">
			<div className="mt-4 rounded-lg border bg-white">
				<div className="p-4">
					<div className="flex items-center justify-between mb-4">
						<div className="flex items-center gap-2">
							<select className="border rounded-md px-3 py-2 text-sm">
								<option>Warehouse</option>
								<option>Not Assigned</option>
							</select>
							<input placeholder="Search items..." className="ml-2 rounded-md border px-3 py-2 text-sm" />
							<button className="ml-2 px-3 py-2 rounded-md border">⟳</button>
						</div>
						<div>
							<button className="px-3 py-1 rounded-md border">Request Item</button>
						</div>
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property Code</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Warehouse</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Added</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK_INVENTORY.slice((page - 1) * perPage, page * perPage).map(item => (
									<tr key={item.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.product}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.propertyCode}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.category}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.warehouse}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{item.quantity}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
											{item.status === "In Stock" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-800">In Stock</span>
											) : item.status === "Out of Stock" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-800">Out of Stock</span>
											) : (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-800">Low Stock</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.dateAdded}</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<div className="flex items-center justify-center gap-2">
												<button className="p-2 rounded-full border text-blue-600">👁️</button>
												<button className="p-2 rounded-full border text-gray-600">✏️</button>
												<button className="p-2 rounded-full border text-red-600">🗑️</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
						<div>Showing 1 to {MOCK_INVENTORY.length} of {MOCK_INVENTORY.length} entries</div>
						<div className="flex items-center gap-2">
							<button className="px-2 py-1 rounded-md border">«</button>
							<button className="px-2 py-1 rounded-md border">‹</button>
							<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
							<button className="px-2 py-1 rounded-md border">›</button>
							<button className="px-2 py-1 rounded-md border">»</button>
							<select className="ml-4 border rounded-md px-2 py-1">
								<option>5</option>
								<option>10</option>
							</select>
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
