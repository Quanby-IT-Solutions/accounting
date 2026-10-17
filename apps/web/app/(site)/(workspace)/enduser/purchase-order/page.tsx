"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type POStatus = "Pending" | "Completed" | "Cancelled"

type PO = {
	id: string
	supplier: string
	requisitionId: string
	dateCreated: string
	totalAmount: string
	stocked: boolean
	status: POStatus
}

const MOCK_DATA: PO[] = []

export default function Page() {
	const [statusFilter, setStatusFilter] = useState<POStatus>("Pending")
	const [page] = useState(1)
	const [perPage] = useState(10)
	const filteredRows = MOCK_DATA.filter(row => row.status === statusFilter)

	return (
		<PsmsModulePage title="Purchase Order" description="Create and monitor purchase requests.">
			<div className="mt-4">
				<div className="bg-background rounded-lg border">
					<div className="p-4">
						<div className="mb-4 flex items-center justify-between">
							<div className="flex-1 pr-2">
								<StepperTabs
									value={statusFilter}
									onValueChange={value => setStatusFilter(value as POStatus)}
									items={[
										{
											value: "Pending",
											label: "Pending",
											count: MOCK_DATA.filter(row => row.status === "Pending").length,
										},
										{
											value: "Completed",
											label: "Completed",
											count: MOCK_DATA.filter(row => row.status === "Completed").length,
										},
										{
											value: "Cancelled",
											label: "Cancelled",
											count: MOCK_DATA.filter(row => row.status === "Cancelled").length,
										},
									]}
								/>
							</div>
							<div>
								<button className="bg-primary rounded-md px-3 py-1 text-white">
									+ Add Purchase Order
								</button>
							</div>
						</div>

						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											PO Number
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Supplier
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Requisition ID
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Date Created
										</th>
										<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Total Amount
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Stocked
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Actions
										</th>
									</tr>
								</thead>
								<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
									{filteredRows.slice((page - 1) * perPage, page * perPage).map(row => (
										<tr key={row.id}>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.id}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.supplier}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.requisitionId}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.dateCreated}
											</td>
											<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.totalAmount}
											</td>
											<td className="px-6 py-4 text-center whitespace-nowrap">
												{row.stocked ? (
													<span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-950/40 dark:text-green-300">
														Yes
													</span>
												) : (
													<span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">
														No
													</span>
												)}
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

						<div className="mt-4 flex items-center justify-between">
							<div className="text-sm text-gray-600 dark:text-slate-300">
								Showing {filteredRows.length} entries
							</div>
							<div className="flex items-center gap-2">
								<button className="rounded-md border px-2 py-1">«</button>
								<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
								<button className="rounded-md border px-2 py-1">»</button>
								<select className="ml-4 rounded-md border px-2 py-1">
									<option>5</option>
									<option>10</option>
								</select>
							</div>
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
