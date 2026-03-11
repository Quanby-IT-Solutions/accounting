"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Department = {
	name: string
	id: string
}

const MOCK_DEPARTMENTS: Department[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Departments" description="Manage departments and organizational units.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<input placeholder="Search Departments" className="border rounded-md px-3 py-2 w-1/3" />
					<button className="px-3 py-1 rounded-md bg-primary text-white">+ Add Department</button>
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department Name</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">ID</th>
								<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-white divide-y divide-gray-200">
							{MOCK_DEPARTMENTS.slice((page - 1) * perPage, page * perPage).map((d, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{d.name}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{d.id}</td>
									<td className="px-6 py-4 whitespace-nowrap text-center">
										<div className="flex items-center justify-center gap-2">
											<button className="p-2 rounded-full border text-indigo-600">✎</button>
											<button className="p-2 rounded-full border text-red-600">🗑</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
					<div>Showing 1 to {MOCK_DEPARTMENTS.length} of {MOCK_DEPARTMENTS.length} entries</div>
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
