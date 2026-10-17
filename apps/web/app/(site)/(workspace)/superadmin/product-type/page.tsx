"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"

type ProductType = {
	name: string
	description: string
}

const MOCK_PRODUCT_TYPES: ProductType[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Product Types" description="Manage product type classifications.">
			<div className="bg-background mt-4 rounded-lg border p-4">
				<div className="mb-4 flex items-center justify-between">
					<button className="border-primary text-primary rounded-md border px-3 py-1">
						+ Add Product Type
					</button>
					<input placeholder="Search Product Types" className="w-1/3 rounded-md border px-3 py-2" />
				</div>

				<RecordTableViewport className="">
					<table className="dark:divide-border min-w-full divide-y divide-gray-200">
						<thead className="bg-background">
							<tr>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
									Name
								</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700 dark:text-slate-300">
									Description
								</th>
								<th className="px-6 py-3 text-center text-sm font-medium text-gray-700 dark:text-slate-300">
									Actions
								</th>
							</tr>
						</thead>
						<tbody className="bg-background">
							{MOCK_PRODUCT_TYPES.slice((page - 1) * perPage, page * perPage).map((p, idx) => (
								<tr key={idx} className={idx === 0 ? "bg-primary/10" : ""}>
									<td className="w-48 px-6 py-4 align-top text-sm text-gray-700 dark:text-slate-300">
										{p.name}
									</td>
									<td className="px-6 py-4 text-sm text-gray-700 dark:text-slate-300">
										{p.description}
									</td>
									<td className="px-6 py-4 text-center whitespace-nowrap">
										<div className="flex items-center justify-center gap-2">
											<button className="rounded-full border p-2 text-indigo-600 dark:text-indigo-400">
												✎
											</button>
											<button className="rounded-full border p-2 text-red-600 dark:text-red-400">
												🗑
											</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</RecordTableViewport>

				<div className="mt-4 flex items-center justify-between text-sm text-gray-600 dark:text-slate-300">
					<div>
						Showing 1 to {MOCK_PRODUCT_TYPES.length} of {MOCK_PRODUCT_TYPES.length} entries
					</div>
					<div className="flex items-center gap-2">
						<button className="rounded-md border px-2 py-1">«</button>
						<button className="rounded-md border px-2 py-1">‹</button>
						<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
						<button className="rounded-md border px-2 py-1">›</button>
						<button className="rounded-md border px-2 py-1">»</button>
						<select className="ml-4 rounded-md border px-2 py-1">
							<option>10</option>
							<option>25</option>
						</select>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
