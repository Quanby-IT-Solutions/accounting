"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type ProductType = {
	name: string
	description: string
}

const MOCK_PRODUCT_TYPES: ProductType[] = [
	{
		name: "Electronics",
		description:
			"Electronics are products that operate using electrical circuits, signals, and components such as microchips, transistors, and sensors. They are designed to process, store, or transmit information and to make everyday tasks easier, faster, and more efficient.",
	},
	{
		name: "Office / School Items",
		description:
			"Office / School items are tools and materials used to support learning, teaching, writing, organizing, and administrative work in schools, colleges, and workplaces. They help improve productivity, maintain records, and facilitate effective communication and study.",
	},
	{
		name: "IT & Technology Items",
		description:
			"IT & Technology Items include all hardware, software, and digital infrastructure required to support an organization's information systems, communication, data processing, and cybersecurity needs. These items enable daily operations, automation, data storage, and connectivity across departments.",
	},
	{
		name: "Raw Materials",
		description:
			"Raw Materials are basic inputs used in the manufacturing or production process. They are transformed into finished or semi-finished goods and are essential for continuous production operations. These materials are typically procured in bulk and consumed during manufacturing.",
	},
	{
		name: "Machinery & Equipment",
		description:
			"Machinery & Equipment consist of mechanical, electrical, or electronic assets used to perform production, processing, construction, or maintenance activities. These items are generally high-value, long-term assets and require installation, operation, and regular maintenance.",
	},
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Product Types" description="Manage product type classifications.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<button className="px-3 py-1 rounded-md border border-primary text-primary">+ Add Product Type</button>
					<input placeholder="Search Product Types" className="border rounded-md px-3 py-2 w-1/3" />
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
							{MOCK_PRODUCT_TYPES.slice((page - 1) * perPage, page * perPage).map((p, idx) => (
								<tr key={idx} className={idx === 0 ? "bg-primary/10" : ""}>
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
					<div>Showing 1 to {MOCK_PRODUCT_TYPES.length} of {MOCK_PRODUCT_TYPES.length} entries</div>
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
