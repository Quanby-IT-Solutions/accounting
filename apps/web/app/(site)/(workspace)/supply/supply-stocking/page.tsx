"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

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

const MOCK_ITEMS: StockItem[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	const totalPrice = MOCK_ITEMS.reduce(
		(s, it) => s + parseFloat(it.price?.replace(/[^0-9.-]+/g, "") || "0") * it.quantity,
		0
	)
	const totalItems = MOCK_ITEMS.reduce((s, it) => s + it.quantity, 0)

	return (
		<PsmsModulePage
			title="Supply Stocking"
			description="Maintain stocking levels and replenishment tasks."
		>
			<div className="bg-background mt-2 rounded-lg border p-4">
				<div className="mb-4 flex items-center justify-between">
					<div className="flex items-center gap-4">
						<div className="flex items-center gap-3">
							<div className="h-8 w-8 rounded-full bg-slate-100" />
							<div className="text-sm">
								<div className="font-medium">Tech Solutions Inc.</div>
								<div className="text-muted-foreground text-xs">Receipt No. R-321</div>
							</div>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<button className="rounded-md border px-3 py-1">+ Stock</button>
						<button className="rounded-md border px-3 py-1">Receipt</button>
						<button className="bg-primary rounded-md px-3 py-1 text-white">Submit</button>
						<button className="rounded-md px-2 py-1">▾</button>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Name
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Property Code
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Storage
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Type
								</th>
								<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase">
									Price
								</th>
								<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase">
									Quantity
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Date Added
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
									Description
								</th>
								<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase">
									Actions
								</th>
							</tr>
						</thead>
						<tbody className="bg-background divide-y divide-gray-200">
							{MOCK_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
								<tr key={item.id}>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">{item.name}</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
										{item.propertyCode}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
										{item.storage}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">{item.type}</td>
									<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700">
										{item.price}
									</td>
									<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700">
										{item.quantity}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
										{item.dateAdded}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
										{item.description}
									</td>
									<td className="px-6 py-4 text-center whitespace-nowrap">
										<div className="flex items-center justify-center gap-2">
											<button className="rounded-full border p-2 text-gray-500">⋯</button>
											<button className="rounded-full border p-2 text-blue-600">📦</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 flex items-center justify-between border-t pt-3 text-sm text-gray-700">
					<div className="flex items-center gap-6">
						<div>
							Total Price: <span className="font-medium">P{totalPrice.toFixed(2)}</span>
						</div>
						<div>
							Total Items: <span className="font-medium">{totalItems}</span>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<button className="rounded-md border px-2 py-1">«</button>
						<button className="rounded-md border px-2 py-1">‹</button>
						<div className="bg-primary/10 rounded-full px-3 py-1">1 of 1</div>
						<button className="rounded-md border px-2 py-1">›</button>
						<button className="rounded-md border px-2 py-1">»</button>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
