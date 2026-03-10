"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type ClassifiedAsset = {
	id: string
	name: string
	description: string
	serial: string
	category: string
	propertyType: string
	depreciable: boolean
	status: string
}

const MOCK: ClassifiedAsset[] = [
	{ id: "1", name: "Generator Set", description: "N/A", serial: "GEN-015-2024", category: "Machinery and Equipment", propertyType: "Tangible", depreciable: true, status: "Issued" },
	{ id: "2", name: "LED Display Panel", description: "N/A", serial: "LED-014-2024", category: "Audio/Visual Equipment", propertyType: "Movable", depreciable: true, status: "Active" },
	{ id: "3", name: "Sound System - PA System", description: "N/A", serial: "SND-013-2024", category: "Audio/Visual Equipment", propertyType: "Movable", depreciable: true, status: "Active" },
	{ id: "4", name: "Motorcycle - Honda TMX 125", description: "N/A", serial: "MC-002-2024", category: "Transportation Equipment", propertyType: "Movable", depreciable: true, status: "Active" },
	{ id: "5", name: "Service Vehicle - Toyota Vios", description: "N/A", serial: "MVC-2024-001", category: "Transportation Equipment", propertyType: "Movable", depreciable: true, status: "Active" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Asset Classification" description="Categorize and tag assets for proper inventory management">
			<div className="mt-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="flex items-center justify-between mb-4 gap-4">
						<div className="flex items-center gap-3 flex-1">
							<input placeholder="Search assets..." className="border rounded-md px-3 py-2 w-full max-w-md" />
							<select className="border rounded-md px-3 py-2">
								<option>All Assets</option>
							</select>
						</div>
						<div />
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-white">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Asset Name ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Description ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Serial Number ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property Type</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Depreciable</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status ⇅</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK.slice((page - 1) * perPage, page * perPage).map(a => (
									<tr key={a.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{a.name}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{a.description}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{a.serial}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-purple-50 text-purple-700 px-3 py-1 rounded-full text-xs">{a.category}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-sky-50 text-sky-700 px-2 py-1 rounded-full text-xs">{a.propertyType}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											{a.depreciable ? (
												<span className="inline-block bg-green-50 text-green-700 px-2 py-1 rounded-full text-xs">Yes</span>
											) : (
												<span className="inline-block bg-red-50 text-red-700 px-2 py-1 rounded-full text-xs">No</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-blue-50 text-blue-700 px-3 py-1 rounded-md text-xs">{a.status}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<button className="text-sky-500">↻</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="flex items-center justify-between mt-6">
						<div className="text-sm text-gray-600">Showing 1 to {MOCK.length} assets</div>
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
