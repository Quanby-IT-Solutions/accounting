"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type PropertyType = {
	name: string
	description: string
}

const MOCK_PROPERTY_TYPES: PropertyType[] = [
	{ name: "Tangible", description: "Physical assets that can be touched and seen" },
	{ name: "Movable", description: "Assets that can be moved from one location to another" },
	{ name: "Fixed Asset", description: "Assets with long-term use and expected life" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Property Types" description="Manage property type classifications.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<button className="px-3 py-1 rounded-md border border-primary text-primary">+ Add Property Type</button>
					<input placeholder="Search Property Types" className="border rounded-md px-3 py-2 w-1/3" />
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-white">
							<tr>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Name</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Description</th>
								<th className="px-6 py-3 text-center text-sm font-medium text-gray-700">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-white">
							{MOCK_PROPERTY_TYPES.slice((page - 1) * perPage, page * perPage).map((p, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 align-top text-sm text-gray-700 w-48">{p.name}</td>
									<td className="px-6 py-4 text-sm text-gray-700">{p.description}</td>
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
					<div>Showing 1 to {MOCK_PROPERTY_TYPES.length} of {MOCK_PROPERTY_TYPES.length} entries</div>
					<div className="flex items-center gap-2">
						<button className="px-2 py-1 rounded-md border">«</button>
						<button className="px-2 py-1 rounded-md border">‹</button>
						<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
						<button className="px-2 py-1 rounded-md border">›</button>
						<button className="px-2 py-1 rounded-md border">»</button>
						<select className="ml-4 border rounded-md px-2 py-1">
							<option>10</option>
							<option>25</option>
						</select>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
