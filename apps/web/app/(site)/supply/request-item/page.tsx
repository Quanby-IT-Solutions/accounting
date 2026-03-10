"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type RequestItem = {
	risNumber: string
	department: string
	requestedBy: string
	dateRequest: string
	status: string
	deliveryStatus?: string
}

const MOCK_REQUESTS: RequestItem[] = [
	{ risNumber: "RIS-20260005", department: "Finance", requestedBy: "Test", dateRequest: "2/18/26, 10:50 AM", status: "Pending", deliveryStatus: "N/A" },
	{ risNumber: "RIS-20260004", department: "Health, Safety & Environment", requestedBy: "Juan Dela Cruz", dateRequest: "2/18/26, 10:49 AM", status: "Pending", deliveryStatus: "N/A" },
	{ risNumber: "RIS-20260003", department: "Finance", requestedBy: "Mike", dateRequest: "2/16/26, 4:59 PM", status: "Issued", deliveryStatus: "Under Delivery" },
	{ risNumber: "RIS-20260002", department: "IT", requestedBy: "Mike", dateRequest: "2/16/26, 4:59 PM", status: "Issued", deliveryStatus: "N/A" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Request Item" description="Manage requested items from departments and users.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<div className="flex items-center w-full">
						<input placeholder="Search requests..." className="w-full max-w-sm rounded-md border px-3 py-2" />
					</div>
					<div>
						<button className="px-3 py-1 rounded-md bg-primary text-white">Request Item</button>
					</div>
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
							{MOCK_REQUESTS.slice((page - 1) * perPage, page * perPage).map(r => (
								<tr key={r.risNumber}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.risNumber}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.department}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.requestedBy}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.dateRequest}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
										<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-800">{r.status}</span>
									</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.deliveryStatus}</td>
									<td className="px-6 py-4 whitespace-nowrap text-center">
										<div className="flex items-center justify-center gap-2">
											<button className="p-2 rounded-full border text-blue-600">👁️</button>
											<button className="p-2 rounded-full border text-green-600">✓</button>
											<button className="p-2 rounded-full border text-orange-600">→</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="flex items-center justify-center mt-4 gap-2">
					<button className="px-2 py-1 rounded-md border">«</button>
					<button className="px-2 py-1 rounded-md border">‹</button>
					<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
					<button className="px-2 py-1 rounded-md border">›</button>
					<button className="px-2 py-1 rounded-md border">»</button>
					<select className="ml-4 border rounded-md px-2 py-1">
						<option>5</option>
						<option>10</option>
					</select>
				</div>
			</div>
		</PsmsModulePage>
	)
}
