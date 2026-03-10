"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type DepRow = {
	id: string
	name: string
	subtitle?: string
	propertyNo: string
	category: string
	acquisitionCost: string
	bookValue: string
	accumulated: string
	depreciationPct: number
	remainingLife: string
	status: string
}

const MOCK: DepRow[] = [
	{ id: '1', name: 'LED Display Panel', subtitle: 'Straight Line', propertyNo: 'AVE-2024-002', category: 'Audio/Visual Equipment', acquisitionCost: '₱95,000.00', bookValue: '₱83,125.00', accumulated: '₱11,875.00', depreciationPct: 12.5, remainingLife: '6.5 yrs', status: 'Active' },
	{ id: '2', name: 'Sound System - PA System', subtitle: 'Straight Line', propertyNo: 'AVE-2024-001', category: 'Audio/Visual Equipment', acquisitionCost: '₱45,000.00', bookValue: '₱39,375.00', accumulated: '₱5,625.00', depreciationPct: 12.5, remainingLife: '6.3 yrs', status: 'Active' },
	{ id: '3', name: 'LED Projector', subtitle: 'Straight Line', propertyNo: 'OE-2024-002', category: 'Office Equipment', acquisitionCost: '₱25,000.00', bookValue: '₱20,833.33', accumulated: '₱4,166.67', depreciationPct: 16.7, remainingLife: '3.3 yrs', status: 'Active' },
	{ id: '4', name: 'Air Conditioner - Split Type', subtitle: 'Straight Line', propertyNo: 'OE-2024-001', category: 'Office Equipment', acquisitionCost: '₱32,000.00', bookValue: '₱28,800.00', accumulated: '₱3,200.00', depreciationPct: 10.0, remainingLife: '8.2 yrs', status: 'Active' },
	{ id: '5', name: 'Photocopier Machine', subtitle: 'Straight Line', propertyNo: 'OE-2024-003', category: 'Office Equipment', acquisitionCost: '₱85,000.00', bookValue: '₱73,125.00', accumulated: '₱11,875.00', depreciationPct: 14.0, remainingLife: '6.2 yrs', status: 'Active' },
]

function ProgressBar({ pct }: { pct: number }) {
	const filled = Math.min(Math.max(pct, 0), 100)
	return (
		<div className="w-24">
			<div className="h-2 bg-gray-200 rounded-full relative">
				<div className="h-2 bg-orange-500 rounded-full" style={{ width: `${filled}%` }} />
			</div>
			<div className="text-xs text-gray-500 mt-1">{pct}%</div>
		</div>
	)
}

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="Asset Depreciation Tracking" description="Monitor asset depreciation based on COA guidelines">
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
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property No.</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category ⇅</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Acquisition Cost ⇅</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Book Value ⇅</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Accumulated Dep. ⇅</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Depreciation %</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Remaining Life ⇅</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status ⇅</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{MOCK.slice((page - 1) * perPage, page * perPage).map(row => (
									<tr key={row.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<div className="text-blue-600 underline">{row.name}</div>
											{row.subtitle && <div className="text-xs text-gray-400">{row.subtitle}</div>}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">{row.propertyNo}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-purple-50 text-purple-700 px-3 py-1 rounded-full text-xs">{row.category}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-right">{row.acquisitionCost}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-right text-green-600">{row.bookValue}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-right text-amber-600">{row.accumulated}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-center">
											<ProgressBar pct={row.depreciationPct} />
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-center text-blue-600">{row.remainingLife}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm">
											<span className="inline-block bg-green-50 text-green-700 px-3 py-1 rounded-md text-xs">{row.status}</span>
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<button className="text-gray-500">◯</button>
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
