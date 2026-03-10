"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Request = {
	risNumber: string
	department: string
	requestedBy: string
	date: string
	status: string
	deliveryStatus: string
}

const MOCK_DATA: Request[] = [
	{ risNumber: "RIS-20260005", department: "Finance", requestedBy: "Test", date: "2/18/26, 10:50 AM", status: "Pending", deliveryStatus: "N/A" },
	{ risNumber: "RIS-20260004", department: "Health, Safety & Environment", requestedBy: "Juan Dela Cruz", date: "2/18/26, 10:49 AM", status: "Pending", deliveryStatus: "N/A" },
	{ risNumber: "RIS-20260003", department: "Finance", requestedBy: "Mike", date: "2/16/26, 4:59 PM", status: "Issued", deliveryStatus: "Under Delivery" },
	{ risNumber: "RIS-20260002", department: "IT", requestedBy: "Mike", date: "2/16/26, 4:59 PM", status: "Issued", deliveryStatus: "N/A" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Request Item" description="Submit and manage item requests.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="flex items-center justify-between mb-4">
						<input placeholder="Search requests..." className="border rounded-md px-3 py-2 w-1/3" />
						<button className="px-3 py-1 rounded-md border">Request Item</button>
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">RIS Number</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Requested By</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Request</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Delivery Status</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK_DATA.slice((page - 1) * perPage, page * perPage).map((row, idx) => (
									<tr key={idx}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.risNumber}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.department}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.requestedBy}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.date}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
											{row.status === "Pending" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-yellow-50 text-yellow-700">{row.status}</span>
											) : (
												<span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-blue-50 text-blue-700">{row.status}</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
											{row.deliveryStatus === "N/A" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-gray-50 text-gray-500">N/A</span>
											) : (
												<span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-blue-50 text-blue-700">{row.deliveryStatus}</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<button className="p-2 rounded-full border text-indigo-600">👁</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
