"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

type SpecialItem = {
	id: string
	name: string
	description?: string
	quantity: number
	unit?: string
	donor?: string
	receivedDate?: string
}

const MOCK_SPECIAL_ITEMS: SpecialItem[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage
			title="Special Receiving"
			description="Handle special receiving workflows and validations."
		>
			<div className="mt-4">
				<div className="bg-background rounded-lg border">
					<div className="p-4">
						<div className="mb-4 flex items-center justify-between">
							<div />
							<div>
								<button className="bg-primary rounded-md px-3 py-1 text-white">+ Add Item</button>
							</div>
						</div>
						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
											Item Name
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
											Description
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase">
											Quantity
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
											Unit
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
											Donor
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
											Received Date
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase">
											Actions
										</th>
									</tr>
								</thead>
								<tbody className="bg-background divide-y divide-gray-200">
									{MOCK_SPECIAL_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
										<tr key={item.id}>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
												{item.name}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
												{item.description}
											</td>
											<td className="px-6 py-4 text-center text-sm whitespace-nowrap text-gray-700">
												{item.quantity}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
												{item.unit}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
												{item.donor}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
												{item.receivedDate}
											</td>
											<td className="px-6 py-4 text-center whitespace-nowrap">
												<div className="flex items-center justify-center gap-2">
													<button className="rounded-full border p-2 text-blue-600">👁️</button>
													<button className="rounded-full border p-2 text-gray-600">✏️</button>
													<button className="rounded-full border p-2 text-red-600">🗑️</button>
												</div>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<div className="mt-4 flex items-center justify-center gap-2">
							<button className="rounded-md border px-2 py-1">«</button>
							<button className="rounded-md border px-2 py-1">‹</button>
							<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
							<button className="rounded-md border px-2 py-1">›</button>
							<button className="rounded-md border px-2 py-1">»</button>
							<select className="ml-4 rounded-md border px-2 py-1">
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
