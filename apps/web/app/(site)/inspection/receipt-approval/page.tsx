"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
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
				<div className="rounded-lg border bg-white">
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

						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Receipt Number</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Supplier Name</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Delivery Date</th>
										<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Notes</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
									</tr>
								</thead>
								<tbody className="bg-white divide-y divide-gray-200">
									{filteredRows.slice((page - 1) * perPage, page * perPage).map((row, idx) => (
										<tr key={idx}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">📜 {row.receiptNumber}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.supplierName}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.deliveryDate}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{row.totalAmount}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.notes}</td>
											<td className="px-6 py-4 whitespace-nowrap text-center">
												<div className="flex items-center justify-center gap-2">
													<button className="p-2 rounded-full border text-green-600">☑</button>
													<button className="p-2 rounded-full border text-red-600">✖</button>
													<button className="p-2 rounded-full border text-green-500">➜</button>
												</div>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<div className="flex items-center justify-between mt-4">
							<div className="text-sm text-gray-600">Showing {filteredRows.length} entries</div>
							<div className="flex items-center gap-2">
								<button className="px-2 py-1 rounded-md border">«</button>
								<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
								<button className="px-2 py-1 rounded-md border">»</button>
								<select className="ml-4 border rounded-md px-2 py-1">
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
