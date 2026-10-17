"use client"

import { useMemo, useState } from "react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import {
	extractAppRoleOrDefault,
	extractUserEmail,
	extractUserId,
	extractUserName,
} from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type ReturnDeliveryStatus = "In Transit" | "Received by Supply" | "Cancelled"

type ReturnDeliveryRecord = {
	id: string
	returnNo: string
	issuedItemId: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	barcode: string
	requestedQty: number
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	requestedAt: string
	status: ReturnDeliveryStatus
	note?: string
	batchAllocations: Array<{
		batchNo: string
		qty: number
		expiryDate?: string
	}>
	receivedAt?: string
	receivedBy?: string
	receiveRemarks?: string
}

function normalize(value: string) {
	return value.trim().toLowerCase()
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

function statusClassName(status: ReturnDeliveryStatus) {
	if (status === "In Transit")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "Received by Supply")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const currentUserId = extractUserId(session?.user)
	const currentUserEmail = extractUserEmail(session?.user)
	const currentUserName = extractUserName(session?.user)

	const { value: rows, isHydrating } = useGamCollectionState<ReturnDeliveryRecord[]>({
		moduleKey: "return-delivery-tracking",
		collectionKey: "rows",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<ReturnDeliveryStatus>("In Transit")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [viewRow, setViewRow] = useState<ReturnDeliveryRecord | null>(null)

	const myRows = useMemo(() => {
		if (!currentUserId && !currentUserEmail && !currentUserName) return []
		const normalizedName = normalize(currentUserName ?? "")
		const normalizedEmail = normalize(currentUserEmail ?? "")
		return rows.filter(row => {
			if (row.requestedByRole && row.requestedByRole !== "enduser") return false
			if (currentUserId && row.requestedById === currentUserId) return true
			if (normalizedEmail && normalize(row.requestedByEmail ?? "") === normalizedEmail) return true
			return normalizedName.length > 0 && normalize(row.requestedByName) === normalizedName
		})
	}, [rows, currentUserId, currentUserEmail, currentUserName])

	const statusCounts = useMemo(
		() => ({
			inTransit: myRows.filter(row => row.status === "In Transit").length,
			received: myRows.filter(row => row.status === "Received by Supply").length,
			cancelled: myRows.filter(row => row.status === "Cancelled").length,
		}),
		[myRows]
	)

	const filteredRows = useMemo(() => {
		return myRows.filter(row => {
			const haystack =
				`${row.returnNo} ${row.risNo} ${row.stockNo} ${row.description} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return row.status === statusFilter && matchedSearch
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
				title="Delivery Tracking"
				description="Track your item returns while they are in transit and when received by Supply."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/enduser/delivery-tracking")) {
		return (
			<PsmsModulePage
				title="Delivery Tracking"
				description="Track your item returns while they are in transit and when received by Supply."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only department-user accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Delivery Tracking"
			description="Track your item returns while they are in transit and when received by Supply."
		>
			<div className="bg-background rounded-lg border p-4">
				<div>
					<StepperTabs
						value={statusFilter}
						onValueChange={value => setStatusFilter(value as ReturnDeliveryStatus)}
						items={[
							{ value: "In Transit", label: "In Transit", count: statusCounts.inTransit },
							{ value: "Received by Supply", label: "Received", count: statusCounts.received },
							{ value: "Cancelled", label: "Cancelled", count: statusCounts.cancelled },
						]}
					/>
				</div>

				<div className="mt-3 grid gap-2 md:grid-cols-4">
					<input
						value={search}
						onChange={event => setSearch(event.target.value)}
						placeholder="Search return ref, RIS, stock no, description, barcode"
						className="rounded-md border px-3 py-2 text-sm md:col-span-3"
					/>
					<div className="text-muted-foreground text-xs md:text-right">
						Showing: <span className="text-foreground font-medium">{statusFilter}</span>
					</div>
				</div>

				<RecordTableViewport className="mt-4">
					<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="px-3 py-2 text-left">Return Ref</th>
								<th className="px-3 py-2 text-left">RIS</th>
								<th className="px-3 py-2 text-left">Item</th>
								<th className="px-3 py-2 text-right">Qty</th>
								<th className="px-3 py-2 text-left">Requested</th>
								<th className="px-3 py-2 text-left">Status</th>
								<th className="px-3 py-2 text-left">Received Details</th>
								<th className="px-3 py-2 text-left">Actions</th>
							</tr>
						</thead>
						<tbody>
							{paginatedRows.length === 0 && (
								<tr>
									<td colSpan={8} className="text-muted-foreground px-3 py-8 text-center text-sm">
										No return deliveries found.
									</td>
								</tr>
							)}
							{paginatedRows.map(row => (
								<tr key={row.id} className="border-b align-top">
									<td className="px-3 py-2">
										<p className="font-medium">{row.returnNo}</p>
										<p className="text-muted-foreground text-xs">{row.stockNo}</p>
									</td>
									<td className="px-3 py-2">
										<p className="font-medium">{row.risNo}</p>
										<p className="text-muted-foreground text-xs">{row.fundCluster}</p>
									</td>
									<td className="px-3 py-2">
										<p className="font-medium">{row.description}</p>
										<p className="text-muted-foreground text-xs">
											{row.category} · {row.unit} · {row.barcode}
										</p>
									</td>
									<td className="px-3 py-2 text-right font-medium">{row.requestedQty}</td>
									<td className="text-muted-foreground px-3 py-2 text-xs">
										{formatDateTime(row.requestedAt)}
									</td>
									<td className="px-3 py-2">
										<span
											className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(row.status)}`}
										>
											{row.status}
										</span>
									</td>
									<td className="text-muted-foreground px-3 py-2 text-xs">
										{row.receivedAt ? (
											<div>
												<p>{formatDateTime(row.receivedAt)}</p>
												<p>{row.receivedBy ?? "Supply"}</p>
											</div>
										) : (
											"Waiting for Supply receiving."
										)}
									</td>
									<td className="px-3 py-2">
										<DataTableRowActions row={row} onView={setViewRow} customActions={[]} />
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</RecordTableViewport>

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

			<Dialog
				open={Boolean(viewRow)}
				onOpenChange={open => {
					if (!open) setViewRow(null)
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Return Delivery Details</DialogTitle>
						<DialogDescription>Review full return delivery tracking details.</DialogDescription>
					</DialogHeader>

					{viewRow ? (
						<div className="grid gap-3 text-sm sm:grid-cols-2">
							<div>
								<p className="text-muted-foreground text-xs">Return Ref</p>
								<p className="font-medium">{viewRow.returnNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Status</p>
								<p className="font-medium">{viewRow.status}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">RIS No.</p>
								<p className="font-medium">{viewRow.risNo}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Stock No.</p>
								<p className="font-medium">{viewRow.stockNo}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Item</p>
								<p className="font-medium">{viewRow.description}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Requested Qty</p>
								<p className="font-medium">{viewRow.requestedQty}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Requested At</p>
								<p className="font-medium">{formatDateTime(viewRow.requestedAt)}</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Office / Division</p>
								<p className="font-medium">
									{viewRow.officeName} · {viewRow.division}
								</p>
							</div>
							<div>
								<p className="text-muted-foreground text-xs">Fund Cluster</p>
								<p className="font-medium">{viewRow.fundCluster}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Batch Allocations</p>
								<div className="mt-1 space-y-1">
									{viewRow.batchAllocations.map((batch, index) => (
										<p key={`${viewRow.id}-batch-${index}`}>
											{batch.batchNo} · qty {batch.qty}
											{batch.expiryDate ? ` · exp ${batch.expiryDate}` : ""}
										</p>
									))}
								</div>
							</div>
							<div className="sm:col-span-2">
								<p className="text-muted-foreground text-xs">Supply Receiving</p>
								<p className="font-medium">
									{viewRow.receivedAt
										? `${formatDateTime(viewRow.receivedAt)} · ${viewRow.receivedBy ?? "Supply"}`
										: "Pending supply receiving"}
								</p>
								{viewRow.receiveRemarks ? (
									<p className="text-muted-foreground mt-1 text-xs">{viewRow.receiveRemarks}</p>
								) : null}
							</div>
						</div>
					) : null}

					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setViewRow(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
