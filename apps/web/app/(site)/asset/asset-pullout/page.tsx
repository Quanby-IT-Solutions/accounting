"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type Pullout = {
	id: string
	assetName: string
	type: string
	reason: string
	pulloutDate: string
	expectedReturn: string
	status: "Pending" | "Approved" | "Rejected"
}

const MOCK: Pullout[] = [
	{
		id: "PLO-2026-001",
		assetName: "Filing Cabinet - 4 Drawer",
		type: "Inspection",
		reason: "test",
		pulloutDate: "Feb 12, 2026",
		expectedReturn: "Feb 18, 2026",
		status: "Pending",
	},
]

export default function Page() {
	const [query, setQuery] = useState("")
	const [filter, setFilter] = useState("All Pullouts")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((p) => {
			if (filter !== "All Pullouts" && p.status !== filter) return false
			if (q && !(p.id.toLowerCase().includes(q) || p.assetName.toLowerCase().includes(q))) return false
			return true
		})
	}, [query, filter])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const items = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Pullout" description="Manage temporary asset removals for maintenance or repairs">
			<div className="rounded-lg border bg-white p-6">
				<div className="flex items-start justify-between mb-4">
					<div>
						<div className="text-lg font-medium">Asset Pullout</div>
						<div className="text-sm text-slate-500">Manage temporary asset removals for maintenance or repairs</div>
					</div>

					<div>
						<button className="rounded-md border border-indigo-200 bg-white px-4 py-2 text-indigo-600">+ New Pullout</button>
					</div>
				</div>

				<div className="mb-4 border-l-4 border-indigo-100 bg-indigo-50 px-4 py-2 text-sm text-indigo-700">
					<strong className="mr-2">Asset Pullout Management:</strong> Manage temporary asset removals for maintenance, repairs, or inspection. Track pullout requests, approve removals, and monitor asset returns.
				</div>

				<div className="flex items-center gap-4 mb-4">
					<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pullouts..." className="rounded-md border px-3 py-2 w-80" />
					<div className="flex-1">
						<StepperTabs
							value={filter}
							onValueChange={value => {
								setFilter(value)
								setPage(1)
							}}
							items={[
								{ value: "All Pullouts", label: "All", count: MOCK.length },
								{ value: "Pending", label: "Pending", count: MOCK.filter(item => item.status === "Pending").length },
								{ value: "Approved", label: "Approved", count: MOCK.filter(item => item.status === "Approved").length },
								{ value: "Rejected", label: "Rejected", count: MOCK.filter(item => item.status === "Rejected").length },
							]}
						/>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Pullout No.</th>
								<th className="py-4">Asset Name</th>
								<th className="py-4">Type</th>
								<th className="py-4">Reason</th>
								<th className="py-4">Pullout Date</th>
								<th className="py-4">Expected Return</th>
								<th className="py-4">Status</th>
								<th className="py-4">Actions</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{items.map((r) => (
								<tr key={r.id} className={`${r.status === 'Pending' ? 'bg-rose-50' : ''} border-t`}>
									<td className="py-4"><a className="text-indigo-600">{r.id}</a></td>
									<td className="py-4">{r.assetName}</td>
									<td className="py-4"><span className="inline-flex rounded-md bg-indigo-50 px-2 py-1 text-xs text-indigo-600">{r.type}</span></td>
									<td className="py-4">{r.reason}</td>
									<td className="py-4">{r.pulloutDate}</td>
									<td className="py-4">{r.expectedReturn} <span className="text-rose-500 ml-2">⚠️</span></td>
									<td className="py-4">
										<span className={`inline-flex rounded-md px-2 py-1 text-xs ${r.status === 'Pending' ? 'bg-amber-50 text-amber-700' : r.status === 'Approved' ? 'bg-indigo-50 text-indigo-600' : 'bg-red-50 text-red-600'}`}>
											{r.status}
										</span>
									</td>
									<td className="py-4 text-slate-500">
										<div className="flex items-center gap-3">
											<button title="View">👁️</button>
											<button title="Approve">✅</button>
											<button title="Reject">❌</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-6 flex items-center justify-center text-slate-500">
					<div className="mr-6">Showing 1 to {Math.min(total, perPage)} of {total}</div>
					<div className="flex items-center gap-2">
						<button className="rounded-md px-3 py-1 border">«</button>
						<button className="rounded-md px-3 py-1 border">‹</button>
						<div className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-600">{page}</div>
						<button className="rounded-md px-3 py-1 border">›</button>
						<button className="rounded-md px-3 py-1 border">»</button>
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
