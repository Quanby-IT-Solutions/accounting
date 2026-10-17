"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"

type Warehouse = {
	id: string
	name: string
	building?: string
	productsCount: number
}

const MOCK_WAREHOUSES: Warehouse[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage
			title="Manage Warehouse"
			description="Configure and maintain warehouse operations."
		>
			<div className="bg-background mt-4 rounded-lg border">
				<div className="p-4">
					<div className="mb-4 flex items-center justify-between">
						<div className="flex items-center gap-6">
							<div className="flex items-center gap-3">
								<nav className="flex gap-4 text-sm">
									<button className="text-primary border-primary border-b-2 pb-2">
										Manage Warehouse
									</button>
									<button className="text-muted-foreground">Warehouse Adjustment</button>
									<button className="text-muted-foreground">Warehouse Transfer</button>
								</nav>
							</div>
						</div>

						<div className="flex items-center gap-3">
							<button className="rounded-md border px-3 py-1">+ Add Warehouse</button>
							<select className="rounded-md border px-3 py-2 text-sm">
								<option>Warehouse</option>
							</select>
							<input placeholder="Search" className="rounded-md border px-3 py-2" />
						</div>
					</div>

					<RecordTableViewport className="">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
										Warehouse
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
										Building
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
										Products
									</th>
									<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
										Actions
									</th>
								</tr>
							</thead>
							<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
								{MOCK_WAREHOUSES.slice((page - 1) * perPage, page * perPage).map(w => (
									<tr key={w.id}>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
											{w.name}
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
											{w.building}
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
											{w.productsCount} items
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

					<div className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-600 dark:text-slate-300">
						<div>Showing 1 to {MOCK_WAREHOUSES.length} entries</div>
						<div className="ml-6 flex items-center gap-2">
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
