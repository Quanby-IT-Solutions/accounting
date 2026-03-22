"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type Disposal = {
	id: string
	type: string
	items: number
	estValue: string
	status: "Pending" | "Approved" | "Completed"
}

const MOCK: Disposal[] = [
	{ id: "DSP-2026-001", type: "Donation", items: 1, estValue: "₱10,000.00", status: "Pending" },
]

export default function Page() {
	const [query, setQuery] = useState("")
	const [filter, setFilter] = useState("All Disposals")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((d) => {
			if (filter !== "All Disposals" && d.status !== filter) return false
			if (q && !(d.id.toLowerCase().includes(q) || d.type.toLowerCase().includes(q))) return false
			return true
		})
	}, [query, filter])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const items = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Disposal" description="Manage disposal of unserviceable and obsolete assets">
			<div className="rounded-lg border bg-white p-6">
				<div className="flex items-start justify-between mb-4">
					<div>
						<div className="text-lg font-medium">Asset Disposal</div>
						<div className="text-sm text-slate-500">Manage disposal of unserviceable and obsolete assets</div>
					</div>

					<div>
						<button className="rounded-md border border-indigo-200 bg-white px-4 py-2 text-indigo-600">+ Initiate Disposal</button>
					</div>
				</div>

				<div className="mb-4 border-l-4 border-indigo-100 bg-indigo-50 px-4 py-2 text-sm text-indigo-700">
					<strong className="mr-2">Asset Disposal Management:</strong> Initiate and manage disposal of unserviceable or obsolete assets. Track disposal requests, document asset conditions, and complete disposal processing.
				</div>

				<div className="flex items-center gap-4 mb-4">
					<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search disposals..." className="rounded-md border px-3 py-2 w-80" />
					<div className="flex-1">
						<StepperTabs
							value={filter}
							onValueChange={value => {
								setFilter(value)
								setPage(1)
							}}
							items={[
								{ value: "All Disposals", label: "All", count: MOCK.length },
								{ value: "Pending", label: "Pending", count: MOCK.filter(item => item.status === "Pending").length },
								{ value: "Approved", label: "Approved", count: MOCK.filter(item => item.status === "Approved").length },
								{ value: "Completed", label: "Completed", count: MOCK.filter(item => item.status === "Completed").length },
							]}
						/>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Disposal No.</th>
								<th className="py-4">Disposal Type</th>
								<th className="py-4">Items</th>
								<th className="py-4">Est. Value</th>
								<th className="py-4">Status</th>
								<th className="py-4">Actions</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{items.map((r) => (
								<tr key={r.id} className="border-t">
									<td className="py-4"><a className="text-indigo-600">{r.id}</a></td>
									<td className="py-4"><span className="inline-flex rounded-md bg-violet-50 px-2 py-1 text-xs text-violet-600">{r.type}</span></td>
									<td className="py-4"><span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-600">{r.items}</span></td>
									<td className="py-4">{r.estValue}</td>
									<td className="py-4">
										<span className={`inline-flex rounded-md px-2 py-1 text-xs ${r.status === 'Pending' ? 'bg-amber-50 text-amber-700' : r.status === 'Approved' ? 'bg-indigo-50 text-indigo-600' : 'bg-green-50 text-green-700'}`}>
											{r.status}
										</span>
									</td>
									<td className="py-4 text-slate-500">
										<div className="flex items-center gap-3">
											<button title="View">👁️</button>
											<button title="Edit">✏️</button>
											<button title="Approve">✅</button>
											<button title="Delete">🗑️</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-6 flex items-center justify-center text-slate-500">
					<div className="mr-6">Showing {total === 0 ? 0 : (page - 1) * perPage + 1} to {Math.min(total, page * perPage)} of {total}</div>
					<div className="flex items-center gap-2">
						<button onClick={() => setPage(1)} className="rounded-md px-3 py-1 border" disabled={page === 1}>«</button>
						<button onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded-md px-3 py-1 border" disabled={page === 1}>‹</button>
						<div className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-600">{page}</div>
						<button onClick={() => setPage((p) => Math.min(pages, p + 1))} className="rounded-md px-3 py-1 border" disabled={page === pages}>›</button>
						<button onClick={() => setPage(pages)} className="rounded-md px-3 py-1 border" disabled={page === pages}>»</button>
						<select className="ml-4 rounded-md border px-2 py-1">
							<option>5</option>
							<option>10</option>
						</select>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
