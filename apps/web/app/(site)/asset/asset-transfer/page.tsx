"use client"

import { useMemo, useState } from "react"
import { PsmsModulePage } from "@/core/components/psms-module-page"

type TransferItem = {
	asset: string
	tag?: string
	currentUser?: string
	issueDate?: string
	duration?: string
	remaining?: string
	eligibility?: string
	condition?: string
}

const MOCK: TransferItem[] = [] // intentionally empty to match screenshot empty state

export default function Page() {
	const [query, setQuery] = useState("")
	const [dept, setDept] = useState("All Departments")
	const [tab, setTab] = useState("Issued Assets")
	const [page, setPage] = useState(1)
	const perPage = 10

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return MOCK.filter((m) => {
			if (tab !== "Issued Assets") return false
			if (dept !== "All Departments" && m.condition !== dept) return false
			if (q && !(m.asset.toLowerCase().includes(q) || (m.tag || "").toLowerCase().includes(q))) return false
			return true
		})
	}, [query, dept, tab])

	const total = filtered.length
	const pages = Math.max(1, Math.ceil(total / perPage))
	const pageItems = filtered.slice((page - 1) * perPage, page * perPage)

	return (
		<PsmsModulePage title="Asset Transfer" description="Transfer assets between departments, users, and locations">
			<div className="rounded-lg border bg-white p-6">
				<div className="mb-4">
					<div className="flex items-center gap-6">
						<nav className="flex items-center gap-6 text-sm">
							<button onClick={() => setTab("Issued Assets")} className={`flex items-center gap-2 ${tab === 'Issued Assets' ? 'text-indigo-600 border-b-2 border-indigo-200 pb-2' : 'text-slate-600'}`}>
								<span>📦</span>
								<span>Issued Assets</span>
							</button>
							<button onClick={() => setTab("Transfer History")} className={`flex items-center gap-2 ${tab === 'Transfer History' ? 'text-indigo-600 border-b-2 border-indigo-200 pb-2' : 'text-slate-600'}`}>
								<span>↺</span>
								<span>Transfer History</span>
							</button>
						</nav>
					</div>

					<div className="mt-4 border-l-4 border-indigo-100 bg-indigo-50 px-4 py-2 text-sm text-indigo-700">
						<strong className="mr-2">Asset Transfer View:</strong> Monitor all issued assets and their transfer eligibility. Assets can be transferred based on duration completion, user request, or administrative needs.
					</div>
				</div>

				<div className="flex items-center gap-4 mt-4 mb-4">
					<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search assets..." className="rounded-md border px-3 py-2 w-80" />
					<select value={dept} onChange={(e) => setDept(e.target.value)} className="rounded-md border px-3 py-2">
						<option>All Departments</option>
						<option>IT</option>
						<option>Marketing</option>
						<option>Human Resources</option>
					</select>

					<div className="ml-auto text-sm text-indigo-600">Total <div className="text-2xl font-semibold">{total}</div></div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full table-auto">
						<thead>
							<tr className="text-left text-sm text-slate-500">
								<th className="py-4">Asset Details</th>
								<th className="py-4">Current User</th>
								<th className="py-4">Issue Date</th>
								<th className="py-4">Duration</th>
								<th className="py-4">Remaining Time</th>
								<th className="py-4">Transfer Eligibility</th>
								<th className="py-4">Condition</th>
								<th className="py-4">Actions</th>
							</tr>
						</thead>
						<tbody className="text-sm text-slate-700">
							{pageItems.length === 0 ? (
								<tr>
									<td colSpan={8} className="py-12 text-center text-slate-400">
										<div className="text-2xl">🔍</div>
										<div className="mt-3">No issued assets found</div>
									</td>
								</tr>
							) : (
								pageItems.map((r, idx) => (
									<tr key={idx} className="border-t">
										<td className="py-4">
											<div className="font-medium">{r.asset}</div>
											{r.tag && <div className="text-xs text-slate-400">{r.tag}</div>}
										</td>
										<td className="py-4">{r.currentUser || '-'}</td>
										<td className="py-4">{r.issueDate || '-'}</td>
										<td className="py-4">{r.duration || '-'}</td>
										<td className="py-4">{r.remaining || '-'}</td>
										<td className="py-4">{r.eligibility || '-'}</td>
										<td className="py-4">{r.condition || '-'}</td>
										<td className="py-4 text-slate-500">•</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>

				<div className="mt-6 flex items-center justify-center text-slate-500">
					<div className="mr-6">Showing 0 to 0 of 0 issued assets</div>
					<div className="flex items-center gap-2">
						<button className="rounded-md px-3 py-1 border text-slate-300" disabled>«</button>
						<button className="rounded-md px-3 py-1 border text-slate-300" disabled>‹</button>
						<button className="rounded-md px-3 py-1 border text-slate-300" disabled>›</button>
						<button className="rounded-md px-3 py-1 border text-slate-300" disabled>»</button>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
