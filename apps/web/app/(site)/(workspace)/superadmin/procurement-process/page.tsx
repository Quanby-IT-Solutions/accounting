"use client"

import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

type ProcStep = {
	level: number
	name: string
	variant?: "Public" | "Alternative"
}

const MOCK_PROC_STEPS: ProcStep[] = []

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)
	const [tab, setTab] = useState<"Public" | "Alternative">("Public")

	const visible = MOCK_PROC_STEPS.filter(s => s.variant === tab)

	return (
		<PsmsModulePage
			title="Procurement Process"
			description="Define and manage procurement processes."
		>
			<div className="bg-background mt-4 rounded-lg border p-4">
				<div className="mb-4 flex items-center justify-between">
					<input placeholder="Search" className="w-1/3 rounded-md border px-3 py-2" />
					<button className="border-primary text-primary rounded-md border px-3 py-1">
						+ Add Process
					</button>
				</div>

				<div className="border-b">
					<nav className="-mb-px flex space-x-6">
						<button
							onClick={() => setTab("Public")}
							className={`border-b-2 px-1 py-3 ${tab === "Public" ? "border-primary text-primary" : "border-transparent text-gray-500"}`}
						>
							Public
						</button>
						<button
							onClick={() => setTab("Alternative")}
							className={`border-b-2 px-1 py-3 ${tab === "Alternative" ? "border-primary text-primary" : "border-transparent text-gray-500"}`}
						>
							Alternative
						</button>
					</nav>
				</div>

				<div className="mt-4 overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-background">
							<tr>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">&nbsp;</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Level</th>
								<th className="px-6 py-3 text-left text-sm font-medium text-gray-700">Name</th>
								<th className="px-6 py-3 text-center text-sm font-medium text-gray-700">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-background">
							{visible.slice((page - 1) * perPage, page * perPage).map((s, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">≡</td>
									<td className="px-6 py-4 text-sm whitespace-nowrap text-gray-700">{s.level}</td>
									<td className="px-6 py-4 text-sm text-gray-700">{s.name}</td>
									<td className="px-6 py-4 text-center whitespace-nowrap">
										<div className="flex items-center justify-center gap-2">
											<button className="rounded-full border p-2 text-indigo-600">✎</button>
											<button className="rounded-full border p-2 text-red-600">🗑</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
					<div>
						Showing 1 to {visible.length} of {visible.length} entries
					</div>
					<div className="flex items-center gap-2">
						<button className="rounded-md border px-2 py-1">«</button>
						<button className="rounded-md border px-2 py-1">‹</button>
						<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
						<button className="rounded-md border px-2 py-1">›</button>
						<button className="rounded-md border px-2 py-1">»</button>
						<select className="ml-4 rounded-md border px-2 py-1">
							<option>10</option>
							<option>25</option>
						</select>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
