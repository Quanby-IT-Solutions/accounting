"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Receipt = {
	receiptNumber: string
	supplierName: string
	deliveryDate: string
	totalAmount: string
	notes?: string
}

const MOCK_DATA: Receipt[] = [
	{ receiptNumber: "R-098", supplierName: "Furniture World Ltd.", deliveryDate: "2/17/26", totalAmount: "₱250,000.00", notes: "Test" },
	{ receiptNumber: "R-768", supplierName: "Electronics Hub", deliveryDate: "2/18/26", totalAmount: "₱50,000.00", notes: "Test" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Receipt Approval" description="Review and approve delivery receipts.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
						<div className="mb-4 p-3 rounded-md border-dashed border text-sm text-gray-600 flex items-center justify-between">
							<div className="flex items-center gap-4">
								<button className="px-3 py-1 rounded-md bg-muted/30">For Approval</button>
								<div className="w-[400px] border-t" />
								<button className="px-3 py-1 rounded-md bg-transparent">Verified</button>
							</div>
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
									{MOCK_DATA.slice((page - 1) * perPage, page * perPage).map((row, idx) => (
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
							<div className="text-sm text-gray-600">Showing {MOCK_DATA.length} entries</div>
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
