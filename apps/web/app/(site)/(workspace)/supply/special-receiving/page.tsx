"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"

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
						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Item Name
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Description
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Quantity
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Unit
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Donor
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Received Date
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Actions
										</th>
									</tr>
								</thead>
								<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
									{MOCK_SPECIAL_ITEMS.slice((page - 1) * perPage, page * perPage).map(item => (
										<tr key={item.id}>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.name}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.description}
											</td>
											<td className="px-6 py-4 text-center text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.quantity}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.unit}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.donor}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{item.receivedDate}
											</td>
											<td className="px-6 py-4 text-center whitespace-nowrap">
												<div className="flex items-center justify-center gap-2">
													<button className="rounded-full border p-2 text-blue-600 dark:text-blue-400">
														👁️
													</button>
													<button className="rounded-full border p-2 text-gray-600 dark:text-slate-300">
														✏️
													</button>
													<button className="rounded-full border p-2 text-red-600 dark:text-red-400">
														🗑️
													</button>
												</div>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>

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
