"use client"

import { useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { authClient } from "@/services/better-auth/auth-client"

type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

type IssuedItemLog = {
	id: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	issuedBy: string
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	barcode: string
	status: "Issued" | "Returned"
	batchAllocations: BatchAllocation[]
}

function normalize(value: string) {
	return value.trim().toLowerCase()
}

function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

function extractUserId(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("id" in user)) return null
	const id = (user as { id?: unknown }).id
	return typeof id === "string" ? id : null
}

function extractUserEmail(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("email" in user)) return null
	const email = (user as { email?: unknown }).email
	return typeof email === "string" ? email : null
}

function extractUserName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" ? name : null
}

function formatDateTime(value: string) {
	if (!value) return "—"
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentUserRole = extractRole(session?.user)
	const currentUserId = extractUserId(session?.user)
	const currentUserEmail = extractUserEmail(session?.user)
	const currentUserName = extractUserName(session?.user)

	const { value: rows, isHydrating } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const myRows = useMemo(() => {
		if (!currentUserId && !currentUserEmail && !currentUserName) return []
		const normalizedName = normalize(currentUserName ?? "")
		const normalizedEmail = normalize(currentUserEmail ?? "")
		return rows.filter(row => {
			if (row.requestedByRole && row.requestedByRole !== "enduser") return false
			const requesterId = row.requestedById ?? ""
			const requesterEmail = normalize(row.requestedByEmail ?? "")
			const requesterName = normalize(row.requestedByName ?? "")
			if (currentUserId && requesterId === currentUserId) return true
			if (normalizedEmail && requesterEmail === normalizedEmail) return true
			return normalizedName.length > 0 && requesterName === normalizedName
		})
	}, [rows, currentUserId, currentUserEmail, currentUserName])

	const filteredRows = useMemo(() => {
		return myRows.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const haystack = `${row.risNo} ${row.stockNo} ${row.description} ${row.category} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [myRows, search, statusFilter])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, safePage, pageSize])

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (currentUserRole !== "enduser") {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only `enduser` accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="My Issued Items"
			description="Track all items issued to you, including RIS reference, barcode, and batch details."
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search RIS, stock no, description, barcode"
							className="rounded-md border px-3 py-2 text-sm md:col-span-3"
						/>
						<select
							value={statusFilter}
							onChange={event =>
								setStatusFilter(event.target.value as "All" | "Issued" | "Returned")
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Status</option>
							<option value="Issued">Issued</option>
							<option value="Returned">Returned</option>
						</select>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RIS</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Barcode</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-left">Issued</th>
									<th className="px-3 py-2 text-left">Batches</th>
									<th className="px-3 py-2 text-left">Status</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 && (
									<tr>
										<td colSpan={7} className="px-3 py-8 text-center text-sm text-muted-foreground">
											No issued items found.
										</td>
									</tr>
								)}
								{paginatedRows.map(row => (
									<tr key={row.id} className="border-b align-top">
										<td className="px-3 py-2">
											<p className="font-medium">{row.risNo}</p>
											<p className="text-xs text-muted-foreground">{row.officeName}</p>
										</td>
										<td className="px-3 py-2">
											<p className="font-medium">{row.description}</p>
											<p className="text-xs text-muted-foreground">
												{row.stockNo} · {row.category} · {row.unit}
											</p>
										</td>
										<td className="px-3 py-2">
											<CentralizedBarcode value={row.barcode} height={24} width={1} fontSize={10} />
											<p className="mt-1 text-[11px] text-muted-foreground">{row.barcode}</p>
										</td>
										<td className="px-3 py-2 text-right font-medium">{row.issuedQty}</td>
										<td className="px-3 py-2">
											<p>{formatDateTime(row.issuedAt)}</p>
											<p className="text-xs text-muted-foreground">{row.issuedBy}</p>
										</td>
										<td className="px-3 py-2 text-xs">
											{row.batchAllocations.length > 0 ? (
												row.batchAllocations.map((batch, index) => (
													<p key={`${row.id}-${index}`}>
														{batch.batchNo} × {batch.qty}
													</p>
												))
											) : (
												<span className="text-muted-foreground">—</span>
											)}
										</td>
										<td className="px-3 py-2">
											<Badge
												variant={row.status === "Issued" ? "default" : "secondary"}
												className="text-[11px]"
											>
												{row.status}
											</Badge>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="mt-3">
						<ModulePagination
							page={safePage}
							totalPages={totalPages}
							onPageChange={setPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setPage(1)
							}}
						/>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
