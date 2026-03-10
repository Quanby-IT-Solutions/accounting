"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Asset = {
	id: string
	propertyNo: string
	category: string
	accountableOfficer: string
	department: string
	status: string
	bookValue: string
}

const MOCK_ASSETS: Asset[] = [
	{ id: "Name", propertyNo: "2026-8819", category: "Office Equipment", accountableOfficer: "Miko", department: "Human Resources", status: "For Disposal", bookValue: "N/A" },
	{ id: "Generator Set", propertyNo: "ME-2024-001", category: "Machinery and Equipment", accountableOfficer: "Ramon P. Garcia", department: "IT", status: "Issued", bookValue: "₱165,000.00" },
	{ id: "LED Display Panel", propertyNo: "AVE-2024-002", category: "Audio/Visual Equipment", accountableOfficer: "Jennifer A. Fernandez", department: "Human Resources", status: "Active", bookValue: "₱83,125.00" },
	{ id: "Sound System - PA System", propertyNo: "AVE-2024-001", category: "Audio/Visual Equipment", accountableOfficer: "Ricardo B. Santos", department: "Finance", status: "Active", bookValue: "₱39,375.00" },
	{ id: "Motorcycle - Honda TMX 125", propertyNo: "TE-2024-002", category: "Transportation Equipment", accountableOfficer: "Eric M. Cabrera", department: "Marketing", status: "Active", bookValue: "₱56,875.00" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(5)

	const headerTabs = (
		<nav className="mt-2">
			<ul className="flex gap-6 text-sm">
				<li>
					<a className="text-primary border-b-2 border-primary pb-2">Assets & Registration</a>
				</li>
				<li>
					<a className="text-muted-foreground">Asset Categories</a>
				</li>
				<li>
					<a className="text-muted-foreground">Asset Auditing</a>
				</li>
			</ul>
		</nav>
	)

	return (
		<PsmsModulePage title="Asset & Property Management" description="Manage and track all company assets and properties efficiently." headerChildren={headerTabs}>
			<div className="mt-4">
				<div className="rounded-lg border bg-white">
					<div className="p-4">
								<nav className="mb-4">
									<ul className="flex gap-6 text-sm">
										<li>
											<a className="text-primary border-b-2 border-primary pb-2">Assets & Registration</a>
										</li>
										<li>
											<a className="text-muted-foreground">Asset Categories</a>
										</li>
										<li>
											<a className="text-muted-foreground">Asset Auditing</a>
										</li>
									</ul>
								</nav>
								<div className="flex items-center justify-between mb-4">
							<div className="flex gap-2 text-sm text-muted-foreground">
								<button className="px-3 py-1 rounded-md border bg-white">+ Add Asset</button>
								<button className="px-3 py-1 rounded-md border bg-white">Import</button>
							</div>
							<div className="flex items-center gap-2">
								<div className="flex gap-2">
									<select className="border rounded-md px-3 py-1">
										<option>Category</option>
									</select>
									<select className="border rounded-md px-3 py-1">
										<option>Location</option>
									</select>
									<select className="border rounded-md px-3 py-1">
										<option>Department</option>
									</select>
									<select className="border rounded-md px-3 py-1">
										<option>All Statuses</option>
									</select>
								</div>
								<input placeholder="Search assets" className="border rounded-md px-3 py-1" />
							</div>
						</div>

						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property No.</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Accountable Officer</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department</th>
										<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
										<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Book Value</th>
										<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
									</tr>
								</thead>
								<tbody className="bg-white divide-y divide-gray-200">
									{MOCK_ASSETS.slice((page - 1) * perPage, page * perPage).map(asset => (
										<tr key={asset.propertyNo}>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{asset.id}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{asset.propertyNo}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{asset.category}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{asset.accountableOfficer}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{asset.department}</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
												{asset.status === "Active" && (
													<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-800">Active</span>
												)}
												{asset.status === "Issued" && (
													<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-purple-100 text-purple-800">Issued</span>
												)}
												{asset.status === "For Disposal" && (
													<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800">For Disposal</span>
												)}
											</td>
											<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{asset.bookValue}</td>
											<td className="px-6 py-4 whitespace-nowrap text-center">
												<button className="p-2 rounded-full border text-indigo-500">◯</button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<div className="flex items-center justify-between mt-4">
							<div className="text-sm text-gray-600">Showing {MOCK_ASSETS.length} entries</div>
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
