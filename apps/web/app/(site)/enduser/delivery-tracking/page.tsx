"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Delivery = {
	requester: string
	requisition: string
	date: string
	department: string
	address: string
	status: string
}

const MOCK_DATA: Delivery[] = [
	{ requester: "Mike", requisition: "Requisition Slip No: RIS-20260003", date: "Feb 18, 2026", department: "Finance", address: "Legazpi City", status: "Under Delivery" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Delivery Tracking" description="Track delivery status for requested items.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
						<div className="mb-4 text-center text-sm text-muted-foreground">Under Delivery <span className="text-xs text-muted-foreground">(Items waiting for your verification)</span></div>

						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Requester</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Delivery Address</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
									</tr>
								</thead>
								<tbody className="bg-white divide-y divide-gray-200">
									{MOCK_DATA.slice((page - 1) * perPage, page * perPage).map((row, idx) => (
										<tr key={idx}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
												<div>{row.requester}</div>
												<div className="text-xs text-gray-400">{row.requisition}</div>
											</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.date}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.department}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.address}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
												<span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-yellow-50 text-yellow-700">{row.status}</span>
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
			</div>
		</PsmsModulePage>
	)
}
