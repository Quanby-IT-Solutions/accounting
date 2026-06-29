"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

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
	{
		id: "1",
		name: "Generator Set",
		description: "N/A",
		serial: "GEN-015-2024",
		category: "Machinery and Equipment",
		propertyType: "Tangible",
		depreciable: true,
		status: "Issued",
	},
	{
		id: "2",
		name: "LED Display Panel",
		description: "N/A",
		serial: "LED-014-2024",
		category: "Audio/Visual Equipment",
		propertyType: "Movable",
		depreciable: true,
		status: "Active",
	},
	{
		id: "3",
		name: "Sound System - PA System",
		description: "N/A",
		serial: "SND-013-2024",
		category: "Audio/Visual Equipment",
		propertyType: "Movable",
		depreciable: true,
		status: "Active",
	},
	{
		id: "4",
		name: "Motorcycle - Honda TMX 125",
		description: "N/A",
		serial: "MC-002-2024",
		category: "Transportation Equipment",
		propertyType: "Movable",
		depreciable: true,
		status: "Active",
	},
	{
		id: "5",
		name: "Service Vehicle - Toyota Vios",
		description: "N/A",
		serial: "MVC-2024-001",
		category: "Transportation Equipment",
		propertyType: "Movable",
		depreciable: true,
		status: "Active",
	},
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage
			title="Asset Classification"
			description="Categorize and tag assets for proper inventory management"
		>
			<div className="mt-4">
				<div className="bg-background rounded-lg border p-4">
					<div className="mb-4 flex items-center justify-between gap-4">
						<div className="flex flex-1 items-center gap-3">
							<input
								placeholder="Search assets..."
								className="w-full max-w-md rounded-md border px-3 py-2"
							/>
							<select className="rounded-md border px-3 py-2">
								<option>All Assets</option>
							</select>
						</div>
						<div />
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-background">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Asset Name ⇅
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Description ⇅
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Serial Number ⇅
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Category
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Property Type
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Depreciable
									</th>
									<th className="px-6 py-3 text-left text-xs font-medium tracking-wider text-gray-500 uppercase">
										Status ⇅
									</th>
									<th className="px-6 py-3 text-center text-xs font-medium tracking-wider text-gray-500 uppercase">
										Actions
									</th>
								</tr>
							</thead>
							<tbody className="bg-background divide-y divide-gray-200">
								{MOCK.slice((page - 1) * perPage, page * perPage).map(a => (
									<tr key={a.id}>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-900">{a.name}</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-500">
											{a.description}
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">
											{a.serial}
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap">
											<span className="inline-block rounded-full bg-purple-50 px-3 py-1 text-xs text-purple-700">
												{a.category}
											</span>
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap">
											<span className="inline-block rounded-full bg-sky-50 px-2 py-1 text-xs text-sky-700">
												{a.propertyType}
											</span>
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap">
											{a.depreciable ? (
												<span className="inline-block rounded-full bg-green-50 px-2 py-1 text-xs text-green-700">
													Yes
												</span>
											) : (
												<span className="inline-block rounded-full bg-red-50 px-2 py-1 text-xs text-red-700">
													No
												</span>
											)}
										</td>
										<td className="px-6 py-4 text-sm whitespace-nowrap">
											<span className="inline-block rounded-md bg-blue-50 px-3 py-1 text-xs text-blue-700">
												{a.status}
											</span>
										</td>
										<td className="px-6 py-4 text-center whitespace-nowrap">
											<button className="text-sky-500">↻</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="mt-6 flex items-center justify-between">
						<div className="text-sm text-gray-600">Showing 1 to {MOCK.length} assets</div>
						<div className="flex items-center gap-2">
							<button className="rounded-md border px-2 py-1">«</button>
							<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
							<button className="rounded-md border px-2 py-1">»</button>
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
