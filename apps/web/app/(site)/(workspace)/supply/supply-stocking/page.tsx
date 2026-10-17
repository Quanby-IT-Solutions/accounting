"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"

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
							<div className="dark:bg-muted/65 h-8 w-8 rounded-full bg-slate-100" />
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

				<RecordTableViewport className="">
					<table className="dark:divide-border min-w-full divide-y divide-gray-200">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Name
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Property Code
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Storage
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Type
								</th>
								<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Price
								</th>
								<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Quantity
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Date Added
								</th>
								<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Description
								</th>
								<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
									Actions
								</th>
							</tr>
						</thead>
						<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
							{MOCK_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
								<tr key={item.id}>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.name}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.propertyCode}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.storage}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.type}
									</td>
									<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.price}
									</td>
									<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.quantity}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.dateAdded}
									</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
										{item.description}
									</td>
									<td className="px-6 py-4 text-center whitespace-nowrap">
										<div className="flex items-center justify-center gap-2">
											<button className="rounded-full border p-2 text-gray-500 dark:text-slate-400">
												⋯
											</button>
											<button className="rounded-full border p-2 text-blue-600 dark:text-blue-400">
												📦
											</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</RecordTableViewport>

				<div className="mt-4 flex items-center justify-between border-t pt-3 text-sm text-gray-700 dark:text-slate-300">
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
