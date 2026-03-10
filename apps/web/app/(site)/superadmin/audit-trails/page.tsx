"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type AuditLog = {
	timestamp: string
	user: string
	action: string
	module: string
	description: string
	ip: string
	status: "Success" | "Failed"
}

const MOCK_LOGS: AuditLog[] = [
	{ timestamp: "02/20/2026 03:12 PM", user: "Robert Johnson", action: "Logout", module: "Inventory", description: "Department - Changed user permissions", ip: "192.168.59.3", status: "Success" },
	{ timestamp: "02/19/2026 07:21 PM", user: "Maria Garcia", action: "Logout", module: "Purchase Order", description: "User - Updated user profile information", ip: "192.168.13.155", status: "Failed" },
	{ timestamp: "02/18/2026 09:08 AM", user: "Supply Officer", action: "Export", module: "Office", description: "Department - Created new user account", ip: "192.168.182.195", status: "Success" },
	{ timestamp: "02/17/2026 05:57 PM", user: "Robert Johnson", action: "Export", module: "User Management", description: "Department - Changed user permissions", ip: "192.168.100.113", status: "Failed" },
	{ timestamp: "02/17/2026 08:43 AM", user: "Robert Johnson", action: "View", module: "Authentication", description: "Department - Updated asset information", ip: "192.168.32.226", status: "Success" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Audit Trails" description="View system audit trails and activity logs.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="grid grid-cols-4 gap-4 mb-4 items-end">
					<div>
						<label className="text-xs text-gray-500">Search</label>
						<input placeholder="Search logs..." className="mt-1 w-full border rounded-md px-3 py-2" />
					</div>
					<div>
						<label className="text-xs text-gray-500">Action</label>
						<select className="mt-1 w-full border rounded-md px-3 py-2">
							<option>All Actions</option>
							<option>View</option>
							<option>Export</option>
							<option>Logout</option>
						</select>
					</div>
					<div>
						<label className="text-xs text-gray-500">Module</label>
						<select className="mt-1 w-full border rounded-md px-3 py-2">
							<option>All Modules</option>
							<option>Inventory</option>
							<option>Purchase Order</option>
							<option>User Management</option>
						</select>
					</div>
					<div>
						<label className="text-xs text-gray-500">Status</label>
						<select className="mt-1 w-full border rounded-md px-3 py-2">
							<option>All Status</option>
							<option>Success</option>
							<option>Failed</option>
						</select>
					</div>
				</div>

				<div className="flex items-center gap-3 mb-4">
					<div className="w-64">
						<label className="text-xs text-gray-500">Date Range</label>
						<div className="mt-1 flex items-center gap-2">
							<input placeholder="Select date range" className="w-full border rounded-md px-3 py-2" />
							<button className="px-3 py-2 rounded-md border">📅</button>
						</div>
					</div>
					<div className="ml-auto flex items-center gap-2">
						<button className="px-3 py-2 rounded-md border text-primary">Clear Filters</button>
						<button className="px-3 py-2 rounded-md bg-green-500 text-white">Export</button>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Timestamp</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Module</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Description</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">IP Address</th>
								<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
							</tr>
						</thead>
						<tbody className="bg-white divide-y divide-gray-200">
							{MOCK_LOGS.slice((page - 1) * perPage, page * perPage).map((l, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{l.timestamp}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{l.user}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-blue-600">{l.action}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm">
										<span className="inline-block bg-primary/10 text-primary px-2 py-1 rounded-full text-xs">{l.module}</span>
									</td>
									<td className="px-6 py-4 text-sm text-gray-700">{l.description}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{l.ip}</td>
									<td className="px-6 py-4 whitespace-nowrap text-center">
										{l.status === "Success" ? (
											<span className="px-2 py-1 rounded-full bg-green-100 text-green-700 text-xs">Success</span>
										) : (
											<span className="px-2 py-1 rounded-full bg-red-100 text-red-700 text-xs">Failed</span>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
					<div>Showing 1 to {MOCK_LOGS.length} of {MOCK_LOGS.length} entries</div>
					<div className="flex items-center gap-2">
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
		</PsmsModulePage>
	)
}
