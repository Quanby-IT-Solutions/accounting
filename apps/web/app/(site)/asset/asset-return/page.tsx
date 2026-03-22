"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"

type ReturnRow = {
	id: string
	propertyNo: string
	returnedBy: string
	returnedByRole?: string
	returnDate: string
	status: "Pending" | "Completed" | "Rejected"
}

const MOCK: ReturnRow[] = [
	{ id: "RET-2026-02-001", propertyNo: "OF-2024-001", returnedBy: "Alice Johnson", returnedByRole: "Supply Head", returnDate: "Feb 12, 2026", status: "Pending" },
]

export default function Page() {
	const [query, setQuery] = useState("")
	const [filter, setFilter] = useState("All Returns")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((r) => {
			if (filter !== "All Returns" && r.status !== filter) return false
			if (q && !(r.id.toLowerCase().includes(q) || r.returnedBy.toLowerCase().includes(q) || r.propertyNo.toLowerCase().includes(q))) return false
			return true
		})
	}, [query, filter])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const items = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Return" description="Process asset returns from departments and officers">
			<div className="rounded-lg border bg-white p-6">
				<div className="flex items-start justify-between mb-4">
					<div>
						<div className="text-lg font-medium">Asset Return</div>
						<div className="text-sm text-slate-500">Process asset returns from departments and officers</div>
					</div>

					<div>
						<button className="rounded-md border border-indigo-200 bg-white px-4 py-2 text-indigo-600">Record Return</button>
					</div>
				</div>

				<div className="mb-4 border-l-4 border-indigo-100 bg-indigo-50 px-4 py-2 text-sm text-indigo-700">
					<strong className="mr-2">Asset Return Management:</strong> Process asset returns from departments and officers. Verify returns, assess condition, and route assets for reissue, repair, or disposal.
				</div>

				<div className="flex items-center gap-4 mb-4">
					<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search returns..." className="rounded-md border px-3 py-2 w-80" />
					<div className="flex-1">
						<StepperTabs
							value={filter}
							onValueChange={value => {
								setFilter(value)
								setPage(1)
							}}
							items={[
								{ value: "All Returns", label: "All", count: MOCK.length },
								{ value: "Pending", label: "Pending", count: MOCK.filter(item => item.status === "Pending").length },
								{ value: "Completed", label: "Completed", count: MOCK.filter(item => item.status === "Completed").length },
								{ value: "Rejected", label: "Rejected", count: MOCK.filter(item => item.status === "Rejected").length },
							]}
						/>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Return No.</th>
								<th className="py-4">Property No.</th>
								<th className="py-4">Returned By</th>
								<th className="py-4">Return Date</th>
								<th className="py-4">Status</th>
								<th className="py-4">Actions</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{items.length === 0 ? (
								<tr>
									<td colSpan={6} className="py-12 text-center text-slate-400">No returns found</td>
								</tr>
							) : (
								items.map((r) => (
									<tr key={r.id} className="border-t">
										<td className="py-4"><a className="text-indigo-600">{r.id}</a></td>
										<td className="py-4">{r.propertyNo}</td>
										<td className="py-4">
											<div className="font-medium">{r.returnedBy}</div>
											{r.returnedByRole && <div className="text-xs text-slate-400">{r.returnedByRole}</div>}
										</td>
										<td className="py-4">{r.returnDate}</td>
										<td className="py-4">
											<span className={`inline-flex rounded-md px-2 py-1 text-xs ${r.status === 'Pending' ? 'bg-amber-50 text-amber-700' : r.status === 'Completed' ? 'bg-indigo-50 text-indigo-600' : 'bg-red-50 text-red-600'}`}>
												{r.status}
											</span>
										</td>
										<td className="py-4 text-slate-500">
											<div className="flex items-center gap-3">
												<button title="View">👁️</button>
												{r.status === 'Pending' && <button title="Confirm">✅</button>}
											</div>
										</td>
									</tr>
								))
							)}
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
