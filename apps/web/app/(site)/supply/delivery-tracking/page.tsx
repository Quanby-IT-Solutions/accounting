"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type DeliveryItem = {
	id: string
	requester: string
	risNumber: string
	date: string
	department: string
	deliveryAddress: string
	status: string
}

const MOCK_DELIVERIES: DeliveryItem[] = [
	{
		id: "d1",
		requester: "Mike",
		risNumber: "RIS-20260003",
		date: "Feb 18, 2026",
		department: "Finance",
		deliveryAddress: "Legazpi City",
		status: "Under Delivery",
	},
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="Delivery Tracking" description="Track delivery movement and confirmation status.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
						<div className="flex items-center justify-between mb-4">
							<div className="flex gap-3 text-sm text-muted-foreground">
								<button className="px-3 py-1 rounded-md bg-muted/30">Under Delivery <span className="text-xs text-muted-foreground">(In Progress)</span></button>
								<button className="px-3 py-1 rounded-md bg-transparent">Delivered</button>
								<button className="px-3 py-1 rounded-md bg-transparent">Cancelled</button>
							</div>
						</div>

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
									{MOCK_DELIVERIES.slice((page - 1) * perPage, page * perPage).map(item => (
										<tr key={item.id}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
												<div className="font-medium">{item.requester}</div>
												<div className="text-xs text-muted-foreground">Requisition Slip No: {item.risNumber}</div>
											</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.date}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.department}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.deliveryAddress}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-800">{item.status}</span>
											</td>
											<td className="px-6 py-4 whitespace-nowrap text-center">
												<div className="flex items-center justify-center gap-2">
													<button className="p-2 rounded-full border text-blue-600">👁️</button>
													<button className="p-2 rounded-full border text-red-600">✖</button>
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
				</div>
			</div>
		</PsmsModulePage>
	)
}
