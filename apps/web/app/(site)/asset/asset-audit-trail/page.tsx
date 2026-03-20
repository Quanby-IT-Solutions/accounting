"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"

type Audit = {
	date: string
	time?: string
	user: string
	role?: string
	action: string
	module: string
	recordId: string
	remarks: string
}

const MOCK: Audit[] = [
	{ date: "02/12/2026", time: "02:37 AM", user: "Alice Johnson", role: "Supply", action: "Updated", module: "Classification", recordId: "880e8400-e29b-41d4-a716-446655440000", remarks: "Updated asset status to ACTIVE" },
	{ date: "02/12/2026", time: "02:36 AM", user: "Alice Johnson", role: "Supply", action: "Created", module: "Disposal", recordId: "453bd98d-a55f-47ff-a6c6-9bccd2820001", remarks: "Created disposal DSP-2026-001" },
	{ date: "02/12/2026", time: "02:35 AM", user: "Alice Johnson", role: "Supply", action: "Created", module: "Pullout", recordId: "2580cd22-d06b-4e60-aee8-c71730d00002", remarks: "Created pullout PLO-2026-001 for asset 880e8400..." },
	{ date: "02/12/2026", time: "02:34 AM", user: "Alice Johnson", role: "Supply", action: "Approved", module: "Issuance", recordId: "73776ea0-0d5b-4ddc-a791-da548e840003", remarks: "Approved issuance ISS-2026-02-001" },
	{ date: "02/12/2026", time: "02:33 AM", user: "Alice Johnson", role: "Supply", action: "Updated", module: "Issuance", recordId: "73776ea0-0d5b-4ddc-a791-da548e840003", remarks: "Updated issuance ISS-2026-02-001" },
]

export default function Page() {
	const [query, setQuery] = useState("")
	const [actionFilter, setActionFilter] = useState("All Actions")
	const [moduleFilter, setModuleFilter] = useState("All Modules")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((a) => {
			if (actionFilter !== "All Actions" && a.action !== actionFilter) return false
			if (moduleFilter !== "All Modules" && a.module !== moduleFilter) return false
			if (q && !(a.user.toLowerCase().includes(q) || a.recordId.toLowerCase().includes(q) || a.remarks.toLowerCase().includes(q))) return false
			return true
		})
	}, [query, actionFilter, moduleFilter])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const items = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Audit Trail" description="Track and monitor all asset management activities and changes">
			<div className="rounded-lg border bg-white p-6">
				<div className="mb-4">
					<div className="text-lg font-medium">Asset Audit Trail</div>
					<div className="text-sm text-slate-500">Track and monitor all asset management activities and changes</div>
				</div>

				<div className="flex items-center gap-3 mb-4">
					<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search audit trails..." className="rounded-md border px-3 py-2 w-96" />
					<select value={actionFilter} onChange={(e) => { setActionFilter(e.target.value); setPage(1) }} className="rounded-md border px-3 py-2">
						<option>All Actions</option>
						<option>Created</option>
						<option>Updated</option>
						<option>Approved</option>
					</select>
					<select value={moduleFilter} onChange={(e) => { setModuleFilter(e.target.value); setPage(1) }} className="rounded-md border px-3 py-2">
						<option>All Modules</option>
						<option>Issuance</option>
						<option>Pullout</option>
						<option>Disposal</option>
						<option>Classification</option>
					</select>
					<input placeholder="Select date range" className="rounded-md border px-3 py-2" />
					<button className="ml-auto rounded-md px-3 py-2 border text-indigo-600">Clear Filters</button>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Date & Time</th>
								<th className="py-4">User</th>
								<th className="py-4">Action</th>
								<th className="py-4">Module</th>
								<th className="py-4">Record ID</th>
								<th className="py-4">Remarks</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{items.map((r, idx) => (
								<tr key={idx} className="border-t">
									<td className="py-4">
										<div>{r.date}</div>
										{r.time && <div className="text-xs text-slate-400">{r.time}</div>}
									</td>
									<td className="py-4">
										<div className="font-medium">{r.user}</div>
										{r.role && <div className="text-xs text-slate-400">{r.role}</div>}
									</td>
									<td className="py-4">
										<span className={`inline-flex rounded-md px-2 py-1 text-xs ${r.action === 'Created' ? 'bg-green-50 text-green-700' : r.action === 'Approved' ? 'bg-green-50 text-green-700' : 'bg-indigo-50 text-indigo-600'}`}>
											{r.action}
										</span>
									</td>
									<td className="py-4"><span className="inline-flex rounded-md bg-violet-50 px-2 py-1 text-xs text-violet-600">{r.module}</span></td>
									<td className="py-4"><a className="text-indigo-600">{r.recordId}</a></td>
									<td className="py-4 text-slate-500">{r.remarks}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-6 flex items-center justify-center text-slate-500">
					<div className="mr-6">Showing {total === 0 ? 0 : (page - 1) * perPage + 1} to {Math.min(total, page * perPage)} of {total} audit trails</div>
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
