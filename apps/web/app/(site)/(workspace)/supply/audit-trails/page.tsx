"use client"

import { useMemo, useState } from "react"
import { Activity02Icon, File01Icon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type MovementTypeFilter = "All" | "Receipts" | "Issues" | "Adjustments"

type StockMovement = {
	id: string
	date: string
	itemId: string
	itemCode: string
	description: string
	documentType: string
	quantity: number
	referenceDoc: string
	enteredBy: string
	qtyBefore: number
	qtyAfter: number
	remarks?: string
}

function formatDate(value: string) {
	if (!value) return "—"
	return new Date(value).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function classifyMovement(type: string): MovementTypeFilter {
	const normalized = type.toLowerCase()
	if (normalized.includes("iar") || normalized.includes("receipt")) return "Receipts"
	if (normalized.includes("ris") || normalized.includes("issue")) return "Issues"
	return "Adjustments"
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const { value: rows, isHydrating } = useGamCollectionState<StockMovement[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "movements-v3",
		initialValue: [],
	})

	const [typeFilter, setTypeFilter] = useState<MovementTypeFilter>("All")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [selected, setSelected] = useState<StockMovement | null>(null)

	const metrics = useMemo(() => {
		return {
			total: rows.length,
			receipts: rows.filter(row => classifyMovement(row.documentType) === "Receipts").length,
			issues: rows.filter(row => classifyMovement(row.documentType) === "Issues").length,
			adjustments: rows.filter(row => classifyMovement(row.documentType) === "Adjustments").length,
		}
	}, [rows])

	const filtered = useMemo(() => {
		return rows
			.filter(row => {
				const movementType = classifyMovement(row.documentType)
				const typeMatch = typeFilter === "All" || movementType === typeFilter
				const text =
					`${row.itemCode} ${row.description} ${row.referenceDoc} ${row.enteredBy} ${row.documentType}`.toLowerCase()
				const searchMatch = search.trim().length === 0 || text.includes(search.toLowerCase())
				return typeMatch && searchMatch
			})
			.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
	}, [rows, typeFilter, search])

	const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const pagedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filtered.slice(start, start + pageSize)
	}, [filtered, safePage, pageSize])

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Audit Trails"
				description="Supply movement trail for inventory receipts, issues, and quantity adjustments."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(currentRole, "/supply/audit-trails")) {
		return (
			<PsmsModulePage
				title="Audit Trails"
				description="Supply movement trail for inventory receipts, issues, and quantity adjustments."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only supply-property and system-admin accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Audit Trails"
			description="Supply movement trail for inventory receipts, issues, and quantity adjustments."
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Movements"
						value={metrics.total}
						icon={<HugeiconsIcon icon={Activity02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Receipts"
						value={metrics.receipts}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Issues"
						value={metrics.issues}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Adjustments"
						value={metrics.adjustments}
						icon={<HugeiconsIcon icon={Activity02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div>
						<StepperTabs
							value={typeFilter}
							onValueChange={value => {
								setTypeFilter(value as MovementTypeFilter)
								setPage(1)
							}}
							items={[
								{ value: "All", label: "All", count: metrics.total },
								{ value: "Receipts", label: "Receipts", count: metrics.receipts },
								{ value: "Issues", label: "Issues", count: metrics.issues },
								{ value: "Adjustments", label: "Adjustments", count: metrics.adjustments },
							]}
						/>
					</div>
					<div className="mt-3 grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => {
								setSearch(event.target.value)
								setPage(1)
							}}
							placeholder="Search item, document, user"
							className="rounded-md border px-3 py-2 text-sm md:col-span-3"
						/>
						<div className="text-muted-foreground flex items-center justify-end text-xs">
							{filtered.length} row(s)
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Date</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Document</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-right">Before</th>
									<th className="px-3 py-2 text-right">After</th>
									<th className="px-3 py-2 text-left">Entered By</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{pagedRows.length === 0 ? (
									<tr>
										<td colSpan={8} className="text-muted-foreground px-3 py-8 text-center text-sm">
											No movement records found.
										</td>
									</tr>
								) : (
									pagedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDate(row.date)}
											</td>
											<td className="px-3 py-2">
												<p className="font-medium">{row.description}</p>
												<p className="text-muted-foreground text-xs">{row.itemCode}</p>
											</td>
											<td className="px-3 py-2">
												<p className="text-xs font-medium">{row.documentType}</p>
												<p className="text-muted-foreground text-xs">{row.referenceDoc}</p>
											</td>
											<td className="px-3 py-2 text-right font-medium">{row.quantity}</td>
											<td className="text-muted-foreground px-3 py-2 text-right text-xs">
												{row.qtyBefore}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-right text-xs">
												{row.qtyAfter}
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">{row.enteredBy}</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={target => setSelected(target as StockMovement)}
												/>
											</td>
										</tr>
									))
								)}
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
			</div>

			<Dialog
				open={Boolean(selected)}
				onOpenChange={open => {
					if (!open) setSelected(null)
				}}
			>
				<DialogContent className="sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Movement Details</DialogTitle>
						<DialogDescription>Detailed inventory movement trail entry.</DialogDescription>
					</DialogHeader>
					{selected ? (
						<div className="grid gap-2 text-sm">
							<p>
								<span className="font-medium">Date:</span> {formatDate(selected.date)}
							</p>
							<p>
								<span className="font-medium">Item:</span> {selected.itemCode} —{" "}
								{selected.description}
							</p>
							<p>
								<span className="font-medium">Document:</span> {selected.documentType} (
								{selected.referenceDoc})
							</p>
							<p>
								<span className="font-medium">Qty Movement:</span> {selected.quantity}
							</p>
							<p>
								<span className="font-medium">Stock:</span> {selected.qtyBefore} →{" "}
								{selected.qtyAfter}
							</p>
							<p>
								<span className="font-medium">Entered By:</span> {selected.enteredBy}
							</p>
							{selected.remarks ? (
								<p>
									<span className="font-medium">Remarks:</span> {selected.remarks}
								</p>
							) : null}
						</div>
					) : null}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setSelected(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
