"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type PPMP = {
	code: string
	projectTitle: string
	office: string
	fiscalYear: string
	status: string
	items: number
	totalAmount: string
	procurementMode: string
}

const MOCK_DATA: PPMP[] = [
	{ code: "IT-2025-001", projectTitle: "IT Infrastructure Upgrade 2025", office: "Faculty's Office - CBA", fiscalYear: "2025", status: "DRAFT", items: 25, totalAmount: "₱25,000,000.00", procurementMode: "Limited Source Bidding" },
	{ code: "RPD-2025-001", projectTitle: "Research Program Development 2025", office: "Faculty's Office - CBA", fiscalYear: "2025", status: "DRAFT", items: 1, totalAmount: "₱500,000.00", procurementMode: "Negotiated Procurement" },
	{ code: "SCD-2025-001", projectTitle: "Smart Campus Development", office: "Faculty's Office - CBA", fiscalYear: "2025", status: "DRAFT", items: 3, totalAmount: "₱3,000,000.00", procurementMode: "Public Bidding" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	return (
		<PsmsModulePage title="PPMP" description="Create and manage Project Procurement Management Plans.">
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
						<div className="flex items-center justify-between mb-4">
							<div className="flex gap-2 text-sm text-muted-foreground">
								<button className="px-3 py-1 rounded-md bg-muted/30">Draft</button>
								<button className="px-3 py-1 rounded-md bg-transparent">For Head Approval</button>
								<button className="px-3 py-1 rounded-md bg-transparent">Consolidation</button>
							</div>
							<div className="flex items-center gap-2">
								<button className="px-3 py-1 rounded-md border">+ Create PPMP</button>
								<button className="px-3 py-1 rounded-md bg-green-50 text-green-700">Finalize All</button>
								<button className="px-3 py-1 rounded-md border">View Document</button>
							</div>
						</div>

						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PPMP Code</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Project Title</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Office</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fiscal Year</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
										<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Items</th>
										<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Procurement Mode</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
									</tr>
								</thead>
								<tbody className="bg-white divide-y divide-gray-200">
									{MOCK_DATA.slice((page - 1) * perPage, page * perPage).map(row => (
										<tr key={row.code}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.code}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.projectTitle}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.office}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.fiscalYear}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.status}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{row.items}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{row.totalAmount}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.procurementMode}</td>
											<td className="px-6 py-4 whitespace-nowrap text-center">
												<div className="flex items-center justify-center gap-2">
													<button className="p-2 rounded-full border text-gray-500">⋯</button>
													<button className="p-2 rounded-full border text-blue-600">✎</button>
													<button className="p-2 rounded-full border text-green-600">▶</button>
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
