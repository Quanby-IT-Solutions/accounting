"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type StockItem = {
	id: string
	name: string
	propertyCode?: string
	storage?: string
	type?: string
	price?: string
	quantity: number
	dateAdded?: string
	description?: string
}

const MOCK_ITEMS: StockItem[] = [
	{ id: "1", name: "Printer Paper", propertyCode: "PC-001", storage: "WH-A", type: "Consumable", price: "P200.00", quantity: 10, dateAdded: "2/16/26", description: "A4, 80gsm" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	const totalPrice = MOCK_ITEMS.reduce((s, it) => s + (parseFloat(it.price?.replace(/[^0-9.-]+/g, "") || "0") * it.quantity), 0)
	const totalItems = MOCK_ITEMS.reduce((s, it) => s + it.quantity, 0)

	return (
		<PsmsModulePage title="Supply Stocking" description="Maintain stocking levels and replenishment tasks.">
			<div className="mt-2 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<div className="flex items-center gap-4">
						<div className="flex items-center gap-3">
							<div className="h-8 w-8 rounded-full bg-slate-100" />
							<div className="text-sm">
								<div className="font-medium">Tech Solutions Inc.</div>
								<div className="text-xs text-muted-foreground">Receipt No. R-321</div>
							</div>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<button className="px-3 py-1 rounded-md border">+ Stock</button>
						<button className="px-3 py-1 rounded-md border">Receipt</button>
						<button className="px-3 py-1 rounded-md bg-primary text-white">Submit</button>
						<button className="px-2 py-1 rounded-md">▾</button>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property Code</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Storage</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
								<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Price</th>
								<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Added</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Description</th>
								<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-white divide-y divide-gray-200">
							{MOCK_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
								<tr key={item.id}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.name}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.propertyCode}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.storage}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.type}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{item.price}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{item.quantity}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.dateAdded}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.description}</td>
									<td className="px-6 py-4 whitespace-nowrap text-center">
										<div className="flex items-center justify-center gap-2">
											<button className="p-2 rounded-full border text-gray-500">⋯</button>
											<button className="p-2 rounded-full border text-blue-600">📦</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 border-t pt-3 flex items-center justify-between text-sm text-gray-700">
					<div className="flex items-center gap-6">
						<div>Total Price: <span className="font-medium">P{totalPrice.toFixed(2)}</span></div>
						<div>Total Items: <span className="font-medium">{totalItems}</span></div>
					</div>

					<div className="flex items-center gap-2">
						<button className="px-2 py-1 rounded-md border">«</button>
						<button className="px-2 py-1 rounded-md border">‹</button>
						<div className="px-3 py-1 rounded-full bg-primary/10">1 of 1</div>
						<button className="px-2 py-1 rounded-md border">›</button>
						<button className="px-2 py-1 rounded-md border">»</button>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
