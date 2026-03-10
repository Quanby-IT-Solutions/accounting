"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Acquisition = {
	id: string
	acquisitionNo: string
	source: string
	dateAcquired: string
	items: number
	totalValue: string
	status: string
}

const MOCK: Acquisition[] = [
	{ id: "1", acquisitionNo: "ACQ-2026-02-001", source: "Donation", dateAcquired: "Feb 12, 2026", items: 1, totalValue: "₱100,000.00", status: "Received" },
	{ id: "2", acquisitionNo: "ACQ-2026-01-001", source: "Donation", dateAcquired: "Jan 30, 2026", items: 1, totalValue: "₱10,000,000.00", status: "Pending" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Asset Acquisition" description="Record and manage asset acquisitions from various sources">
			<div className="mt-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="flex items-start justify-between mb-4 gap-4">
						<div className="flex-1 flex gap-3 items-center">
							<div className="flex items-center gap-2 w-full max-w-md">
								<input placeholder="Search acquisitions..." className="flex-1 border rounded-md px-3 py-2" />
							</div>
							<select className="border rounded-md px-3 py-2">
								<option>All Acquisitions</option>
							</select>
						</div>

						<div>
							<button className="px-3 py-2 rounded-md bg-primary text-white">+ New Acquisition</button>
						</div>
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-white">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Acquisition No. ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Source ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Acquired ⇅</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Items ⇅</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total Value ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status ⇅</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK.slice((page - 1) * perPage, page * perPage).map(row => (
									<tr key={row.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-primary underline">{row.acquisitionNo}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-green-50 text-green-700 px-2 py-1 rounded-md text-xs">{row.source}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.dateAcquired}</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-50 text-blue-600 text-xs">{row.items}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-right">{row.totalValue}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											{row.status === 'Received' ? (
												<span className="inline-flex items-center px-2 py-1 rounded-md bg-blue-50 text-blue-700 text-xs">Received</span>
											) : (
												<span className="inline-flex items-center px-2 py-1 rounded-md bg-amber-50 text-amber-700 text-xs">Pending</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<div className="flex items-center justify-center gap-3 text-gray-500">
												<button className="p-1 rounded-full">◯</button>
												<button className="p-1 rounded-full">✎</button>
												<button className="p-1 rounded-full">✓</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="flex items-center justify-between mt-6">
						<div className="text-sm text-gray-600">Showing 1 to {MOCK.length} acquisitions</div>
						<div className="flex items-center gap-2">
							<button className="px-2 py-1 rounded-md border">«</button>
							<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
							<button className="px-2 py-1 rounded-md border">»</button>
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
