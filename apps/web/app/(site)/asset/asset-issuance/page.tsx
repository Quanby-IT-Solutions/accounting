"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type Issuance = {
	id: string
	date: string
	issuedTo: string
	subtitle?: string
	department: string
	items: number
	status: "Issued" | "Pending" | "Cancelled"
}

const MOCK: Issuance[] = [
	{ id: "ISS-2026-02-001", date: "Feb 12, 2026", issuedTo: "Alice Johnson", subtitle: "Supply Head", department: "Marketing", items: 1, status: "Issued" },
	{ id: "ISS-2024-005", date: "Feb 15, 2024", issuedTo: "Ana Marie Santos", subtitle: "Office Admin", department: "Marketing", items: 1, status: "Issued" },
	{ id: "ISS-2024-004", date: "Feb 10, 2024", issuedTo: "Pedro L. Cruz", subtitle: "IT Staff", department: "Finance", items: 1, status: "Pending" },
	{ id: "ISS-2024-003", date: "Feb 01, 2024", issuedTo: "Roberto C. Torres", subtitle: "HR Manager", department: "IT", items: 1, status: "Issued" },
	{ id: "ISS-2024-002", date: "Jan 25, 2024", issuedTo: "Maria G. Reyes", subtitle: "Administrative Officer", department: "Human Resources", items: 2, status: "Issued" },
]

export default function Page() {
	const [query, setQuery] = useState("")
	const [filter, setFilter] = useState("All Issuances")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((m) => {
			if (q && !(m.id.toLowerCase().includes(q) || m.issuedTo.toLowerCase().includes(q))) return false
			if (filter !== "All Issuances" && m.status !== filter) return false
			return true
		})
	}, [query, filter])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const pageItems = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Issuance" description="Issue assets to departments and personnel.">
			<div className="rounded-lg border bg-white p-6">
					<div className="flex items-start justify-between gap-4 mb-4">
						<div className="w-full max-w-4xl space-y-2">
							<StepperTabs
								value={filter}
								onValueChange={value => {
									setFilter(value)
								setPage(1)
							}}
							items={[
								{ value: "All Issuances", label: "All", count: MOCK.length },
								{ value: "Issued", label: "Issued", count: MOCK.filter(item => item.status === "Issued").length },
								{ value: "Pending", label: "Pending", count: MOCK.filter(item => item.status === "Pending").length },
									{ value: "Cancelled", label: "Cancelled", count: MOCK.filter(item => item.status === "Cancelled").length },
								]}
							/>
							<label className="relative flex-1">
								<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search issuances..." className="w-full rounded-md border px-3 py-2 focus:outline-none" />
							</label>
						</div>

					<div>
						<button className="rounded-md border border-indigo-200 bg-white px-4 py-2 text-indigo-600">+ New Issuance</button>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Issue No.</th>
								<th className="py-4">Date</th>
								<th className="py-4">Issued To</th>
								<th className="py-4">Department</th>
								<th className="py-4">Items</th>
								<th className="py-4">Status</th>
								<th className="py-4">Actions</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{pageItems.map((r) => (
								<tr key={r.id} className="border-t">
									<td className="py-4">
										<a className="text-indigo-600">{r.id}</a>
									</td>
									<td className="py-4">{r.date}</td>
									<td className="py-4">
										<div className="font-medium">{r.issuedTo}</div>
										{r.subtitle && <div className="text-xs text-slate-400">{r.subtitle}</div>}
									</td>
									<td className="py-4">{r.department}</td>
									<td className="py-4">
										<span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-600">{r.items}</span>
									</td>
									<td className="py-4">
										<span className={`inline-flex rounded-md px-2 py-1 text-xs ${r.status === 'Issued' ? 'bg-indigo-50 text-indigo-600' : r.status === 'Pending' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600'}`}>
											{r.status}
										</span>
									</td>
									<td className="py-4">
										<div className="flex items-center gap-3 text-slate-500">
											<button title="View">👁️</button>
											<button title="Print">🖨️</button>
											{r.status === 'Pending' && <button title="Confirm">✅</button>}
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-6 flex items-center justify-between">
					<div className="text-sm text-slate-500">Showing {Math.min(total, (page - 1) * perPage + 1)}–{Math.min(total, page * perPage)} of {total}</div>

					<div className="flex items-center gap-2">
						<button onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded-md px-3 py-1 border">‹</button>
						<div className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-600">{page}</div>
						<button onClick={() => setPage((p) => Math.min(pages, p + 1))} className="rounded-md px-3 py-1 border">›</button>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
