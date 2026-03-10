"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type ProcStep = {
	level: number
	name: string
	variant?: "Public" | "Alternative"
}

const MOCK_PROC_STEPS: ProcStep[] = [
	{ level: 1, name: "Pre-Procurement Conference", variant: "Public" },
	{ level: 2, name: "Invitation to Bid", variant: "Public" },
	{ level: 3, name: "Posting / Publication", variant: "Public" },
	{ level: 4, name: "Pre-bid conference", variant: "Public" },
	{ level: 5, name: "Opening of Bids // Bidding", variant: "Public" },
	{ level: 6, name: "Post Qualification", variant: "Public" },
	{ level: 1, name: "Alternative Step A", variant: "Alternative" },
	{ level: 2, name: "Alternative Step B", variant: "Alternative" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)
	const [tab, setTab] = useState<"Public" | "Alternative">("Public")

	const visible = MOCK_PROC_STEPS.filter((s) => s.variant === tab)

	return (
		<PsmsModulePage title="Procurement Process" description="Define and manage procurement processes.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<input placeholder="Search" className="border rounded-md px-3 py-2 w-1/3" />
					<button className="px-3 py-1 rounded-md border border-primary text-primary">+ Add Process</button>
				</div>

				<div className="border-b">
					<nav className="flex -mb-px space-x-6">
						<button onClick={() => setTab("Public")} className={"py-3 px-1 border-b-2 " + (tab === "Public" ? "border-primary text-primary" : "border-transparent text-gray-500")}>Public</button>
						<button onClick={() => setTab("Alternative")} className={"py-3 px-1 border-b-2 " + (tab === "Alternative" ? "border-primary text-primary" : "border-transparent text-gray-500")}>Alternative</button>
					</nav>
				</div>

				<div className="overflow-x-auto mt-4">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-white">
							<tr>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">&nbsp;</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Level</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Name</th>
								<th className="px-6 py-3 text-center text-sm font-medium text-gray-700">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-white">
							{visible.slice((page - 1) * perPage, page * perPage).map((s, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">≡</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.level}</td>
									<td className="px-6 py-4 text-sm text-gray-700">{s.name}</td>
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
					<div>Showing 1 to {visible.length} of {visible.length} entries</div>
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
