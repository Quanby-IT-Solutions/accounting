"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type SpecialItem = {
	id: string
	name: string
	description?: string
	quantity: number
	unit?: string
	donor?: string
	receivedDate?: string
}

const MOCK_SPECIAL_ITEMS: SpecialItem[] = [
	{ id: "1", name: "Emergency Medical Supplies", description: "First aid kits and medical equipment", quantity: 20, unit: "kits", donor: "", receivedDate: "1/15/24" },
	{ id: "2", name: "Laptop", description: "Test", quantity: 100, unit: "unit", donor: "Mayor", receivedDate: "2/16/26" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Special Receiving" description="Handle special receiving workflows and validations.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
						<div className="flex items-center justify-between mb-4">
							<div />
							<div>
								<button className="px-3 py-1 rounded-md bg-primary text-white">+ Add Item</button>
							</div>
						</div>
						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Item Name</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Description</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Unit</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Donor</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Received Date</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
									</tr>
								</thead>
								<tbody className="bg-white divide-y divide-gray-200">
									{MOCK_SPECIAL_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
										<tr key={item.id}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.name}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.description}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-center">{item.quantity}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.unit}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.donor}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.receivedDate}</td>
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

						<div className="flex items-center justify-center mt-4 gap-2">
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
