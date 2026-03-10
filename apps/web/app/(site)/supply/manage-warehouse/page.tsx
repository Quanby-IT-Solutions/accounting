"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Warehouse = {
	id: string
	name: string
	building?: string
	productsCount: number
}

const MOCK_WAREHOUSES: Warehouse[] = [
	{ id: "w1", name: "Main Warehouse", building: "Building A", productsCount: 2 },
	{ id: "w2", name: "Secondary Warehouse", building: "Building B", productsCount: 1 },
	{ id: "w3", name: "Cold Storage Warehouse", building: "Building C", productsCount: 0 },
	{ id: "w4", name: "Electronics Warehouse", building: "Building D", productsCount: 0 },
	{ id: "w5", name: "Furniture Warehouse", building: "Building E", productsCount: 0 },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Manage Warehouse" description="Configure and maintain warehouse operations.">
			<div className="mt-4 rounded-lg border bg-white">
				<div className="p-4">
					<div className="flex items-center justify-between mb-4">
						<div className="flex items-center gap-6">
							<div className="flex items-center gap-3">
								<nav className="flex gap-4 text-sm">
									<button className="text-primary border-b-2 border-primary pb-2">Manage Warehouse</button>
									<button className="text-muted-foreground">Warehouse Adjustment</button>
									<button className="text-muted-foreground">Warehouse Transfer</button>
								</nav>
							</div>
						</div>

						<div className="flex items-center gap-3">
							<button className="px-3 py-1 rounded-md border">+ Add Warehouse</button>
							<select className="border rounded-md px-3 py-2 text-sm">
								<option>Warehouse</option>
							</select>
							<input placeholder="Search" className="rounded-md border px-3 py-2" />
						</div>
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Warehouse</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Building</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Products</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK_WAREHOUSES.slice((page - 1) * perPage, page * perPage).map(w => (
									<tr key={w.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{w.name}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{w.building}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{w.productsCount} items</td>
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

					<div className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-600">
						<div>Showing 1 to {MOCK_WAREHOUSES.length} entries</div>
						<div className="flex items-center gap-2 ml-6">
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
