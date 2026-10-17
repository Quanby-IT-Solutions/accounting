"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type ReceiptStatus = "For Approval" | "Approved"

type Receipt = {
	receiptNumber: string
	supplierName: string
	deliveryDate: string
	totalAmount: string
	status: ReceiptStatus
	notes?: string
}

const MOCK_DATA: Receipt[] = []

export default function Page() {
	const [statusFilter, setStatusFilter] = useState<ReceiptStatus>("For Approval")
	const [page] = useState(1)
	const [perPage] = useState(10)
	const filteredRows = MOCK_DATA.filter(row => row.status === statusFilter)

	return (
		<PsmsModulePage title="Receipt Approval" description="Review and approve delivery receipts.">
			<div className="mt-4">
				<div className="bg-background rounded-lg border">
					<div className="p-4">
						<div className="mb-4 rounded-md border p-3">
							<StepperTabs
								value={statusFilter}
								onValueChange={value => setStatusFilter(value as ReceiptStatus)}
								items={[
									{
										value: "For Approval",
										label: "For Approval",
										count: MOCK_DATA.filter(row => row.status === "For Approval").length,
									},
									{
										value: "Approved",
										label: "Approved",
										count: MOCK_DATA.filter(row => row.status === "Approved").length,
									},
								]}
							/>
						</div>

						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Receipt Number
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Supplier Name
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Delivery Date
										</th>
										<th className="px-6 py-3 text-right text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Total Amount
										</th>
										<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Notes
										</th>
										<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase dark:text-slate-400">
											Actions
										</th>
									</tr>
								</thead>
								<tbody className="bg-background dark:divide-border divide-y divide-gray-200">
									{filteredRows.slice((page - 1) * perPage, page * perPage).map((row, idx) => (
										<tr key={idx}>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												📜 {row.receiptNumber}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.supplierName}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.deliveryDate}
											</td>
											<td className="px-6 py-4 text-right text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.totalAmount}
											</td>
											<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">
												{row.notes}
											</td>
											<td className="px-6 py-4 text-center whitespace-nowrap">
												<div className="flex items-center justify-center gap-2">
													<button className="rounded-full border p-2 text-green-600 dark:text-green-400">
														☑
													</button>
													<button className="rounded-full border p-2 text-red-600 dark:text-red-400">
														✖
													</button>
													<button className="rounded-full border p-2 text-green-500 dark:text-green-400">
														➜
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
