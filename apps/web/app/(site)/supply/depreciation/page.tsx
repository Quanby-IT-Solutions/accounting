"use client"

import { useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Money03Icon, NoteIcon, ReceiptDollarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { UserStoryModal } from "@/features/gam/components/user-story-modal"
import { useDepreciableBatchesQuery, useBulkUpdateDepreciationMutation } from "@/features/gam/inventory-batches/api/use-inventory-batches"
import {
	calculateDepreciation,
	formatCurrency,
	formatRemainingLife,
	generateDepreciationSchedule,
	getRemainingLifeColor,
	type DepreciationScheduleEntry,
} from "@/lib/depreciation-calculator"

type TrailEntry = {
	period: string
	runDate: string
	monthlyDepreciation: number
	accumulatedToDate: number
	bookValue: number
	postedBy: string
}

type ComputedDepRecord = {
	batchId: number
	itemId: number
	batchNo: string | null
	stockNo: string
	description: string
	category: string
	unitCost: number
	acquisitionDate: Date
	usefulLifeMonths: number
	residualValue: number
	monthlyRate: number
	accumulatedDepreciation: number
	bookValue: number
	remainingMonths: number
	percentDepreciated: number
	isFullyDepreciated: boolean
	storedAccumulated: number
	storedBookValue: number
	trail: TrailEntry[]
}

export default function Page() {
	const { data: inventoryBatches, isLoading: batchesLoading } = useDepreciableBatchesQuery()
	const bulkUpdateDepreciation = useBulkUpdateDepreciationMutation()
	const [expandedRow, setExpandedRow] = useState<{ batchId: number; mode: "schedule" | "trail" } | null>(null)
	const [batchesAutoRanAt, setBatchesAutoRanAt] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [categoryFilter, setCategoryFilter] = useState<"All" | "Semi-Expendable" | "PPE">("All")
	const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Fully Depreciated">("All")

	const computedBatchRecords = useMemo<ComputedDepRecord[]>(() => {
		if (!inventoryBatches) return []

		return inventoryBatches
			.filter(batch => {
				if (!batch.acquisitionDate) return false
				if (!batch.estimatedUsefulLifeMonths || batch.estimatedUsefulLifeMonths <= 0) return false
				if (Number(batch.unitCost) <= 0) return false
				return true
			})
			.map(batch => {
				const unitCost = Number(batch.unitCost)
				const usefulLifeMonths = batch.estimatedUsefulLifeMonths!
				const acquisitionDate = new Date(batch.acquisitionDate!)
				const residualValue = unitCost * 0.10

				const result = calculateDepreciation(unitCost, acquisitionDate, usefulLifeMonths)

				return {
					batchId: batch.id,
					itemId: batch.itemId,
					batchNo: batch.batchNo,
					stockNo: batch.itemStockNo,
					description: batch.itemDescription,
					category: batch.itemCategory,
					unitCost,
					acquisitionDate,
					usefulLifeMonths,
					residualValue,
					monthlyRate: result.monthlyRate,
					accumulatedDepreciation: result.accumulatedDepreciation,
					bookValue: result.bookValue,
					remainingMonths: result.remainingMonths,
					percentDepreciated: result.percentDepreciated,
					isFullyDepreciated: result.isFullyDepreciated,
					storedAccumulated: Number(batch.accumulatedDepreciation),
					storedBookValue: Number(batch.bookValue),
					trail: (batch.depreciationTrail ?? []) as TrailEntry[],
				}
			})
	}, [inventoryBatches])

	useEffect(() => {
		if (!computedBatchRecords.length || bulkUpdateDepreciation.isPending) return

		const staleRecords = computedBatchRecords.filter(record => {
			const accDiff = Math.abs(record.accumulatedDepreciation - record.storedAccumulated)
			const bvDiff = Math.abs(record.bookValue - record.storedBookValue)
			return accDiff > 1 || bvDiff > 1
		})

		if (staleRecords.length === 0) return

		const currentPeriod = new Date().toISOString().slice(0, 7)
		bulkUpdateDepreciation.mutate({
			updates: staleRecords.map(r => ({
				batchId: r.batchId,
				accumulatedDepreciation: r.accumulatedDepreciation,
				bookValue: r.bookValue,
				period: currentPeriod,
				monthlyDepreciation: r.monthlyRate,
			})),
		})
		setBatchesAutoRanAt(new Date().toISOString())
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [computedBatchRecords])

	const filteredRecords = useMemo(() => {
		return computedBatchRecords.filter(rec => {
			if (search.trim()) {
				const q = search.toLowerCase()
				if (!rec.description.toLowerCase().includes(q) && !rec.stockNo.toLowerCase().includes(q) && !(rec.batchNo ?? "").toLowerCase().includes(q)) return false
			}
			if (categoryFilter !== "All" && rec.category !== categoryFilter) return false
			if (statusFilter === "Active" && rec.isFullyDepreciated) return false
			if (statusFilter === "Fully Depreciated" && !rec.isFullyDepreciated) return false
			return true
		})
	}, [computedBatchRecords, search, categoryFilter, statusFilter])

	const totals = useMemo(() => {
		return filteredRecords.reduce(
			(acc, rec) => {
				acc.acquisition += rec.unitCost
				acc.accumulated += rec.accumulatedDepreciation
				acc.book += rec.bookValue
				return acc
			},
			{ acquisition: 0, accumulated: 0, book: 0 },
		)
	}, [filteredRecords])

	return (
		<PsmsModulePage
			title="Inventory Depreciation"
			description="Automated GAM straight-line depreciation for Semi-Expendable and PPE inventory batches. Values are calculated and persisted on each page load."
			headerChildren={
			<UserStoryModal
				title="Inventory Depreciation User Stories"
					story="As an Accountant, I want inventory batch depreciation computed automatically each period so book values remain accurate without manual intervention."
					regulatoryBasis="GAM Volume II — Straight-line method, 10% residual value, estimated useful life per item master."
					acceptanceChecks={[
						"Depreciation is computed automatically on page load.",
						"Book value and accumulated depreciation are persisted back to inventory batches.",
						"Full month-by-month depreciation schedule is viewable per batch.",
						"Remaining life is colour-coded by urgency.",
					]}
				/>
			}
		>
			<div className="space-y-4">

				{/* ── Status bar ───────────────────────────────────────────────────── */}
				<div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5">
					<p className="flex-1 text-[11px] text-blue-700">
						💡 Depreciation is auto-calculated on every page load using the GAM straight-line formula:
						<span className="ml-1 font-mono font-semibold">(Acquisition Cost − Residual) ÷ Useful Life Months</span>.
						Residual value defaults to <span className="font-semibold">10%</span> of acquisition cost.
					</p>
					<div className="flex items-center gap-2">
						{batchesLoading && (
							<span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-medium text-blue-700">
								Loading…
							</span>
						)}
						{bulkUpdateDepreciation.isPending && (
							<span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-medium text-amber-700">
								Syncing to DB…
							</span>
						)}
						{batchesAutoRanAt && !bulkUpdateDepreciation.isPending && (
							<span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
								✓ Auto-updated {new Date(batchesAutoRanAt).toLocaleTimeString("en-PH")}
							</span>
						)}
					</div>
				</div>

				{/* ── Metric cards ─────────────────────────────────────────────────── */}
				<div className="grid gap-3 md:grid-cols-3">
					<ModuleMetricCard
						label="Total Acquisition Cost"
						value={formatCurrency(totals.acquisition)}
						icon={<HugeiconsIcon icon={Money03Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Accumulated Depreciation"
						value={formatCurrency(totals.accumulated)}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Book Value"
						value={formatCurrency(totals.book)}
						icon={<HugeiconsIcon icon={ReceiptDollarIcon} className="size-5" />}
					/>
				</div>

				{/* ── Filters ──────────────────────────────────────────────────────── */}
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-3 md:grid-cols-3">
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Search item, stock no., batch…"
						/>
						<select
							value={categoryFilter}
							onChange={e => setCategoryFilter(e.target.value as typeof categoryFilter)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Categories</option>
							<option value="Semi-Expendable">Semi-Expendable</option>
							<option value="PPE">PPE</option>
						</select>
						<select
							value={statusFilter}
							onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Status</option>
							<option value="Active">Active</option>
							<option value="Fully Depreciated">Fully Depreciated</option>
						</select>
					</div>
					<p className="mt-2 text-[11px] text-slate-400">
						Showing {filteredRecords.length} of {computedBatchRecords.length} depreciable batches
					</p>
				</div>

				{/* ── Main table ───────────────────────────────────────────────────── */}
				<div className="rounded-lg border bg-white">
					{batchesLoading && (
						<div className="flex items-center justify-center py-16">
							<p className="text-sm text-slate-400">Loading inventory batches…</p>
						</div>
					)}

					{!batchesLoading && filteredRecords.length === 0 && (
						<div className="flex flex-col items-center justify-center gap-2 py-16">
							<p className="text-sm font-medium text-slate-500">No depreciable batches found</p>
							<p className="text-xs text-slate-400">
								Register Semi-Expendable or PPE items with an acquisition date and estimated useful life to see them here.
							</p>
						</div>
					)}

					{!batchesLoading && filteredRecords.length > 0 && (
						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200 text-sm">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-slate-500">Item / Batch</th>
										<th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-slate-500">Category</th>
										<th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-slate-500">Acquisition Cost</th>
										<th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-slate-500">Monthly Rate</th>
										<th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-slate-500">Accumulated Dep.</th>
										<th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-slate-500">Book Value</th>
										<th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-slate-500">Depreciation %</th>
										<th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-slate-500">Remaining Life</th>
										<th className="px-4 py-3 text-center text-xs font-semibold tracking-wider text-slate-500">Status</th>
<th className="px-4 py-3 text-center text-xs font-semibold tracking-wider text-slate-500">Schedule / Trail</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-gray-100">
								{filteredRecords.map(rec => {
									const lifeColor = getRemainingLifeColor(rec.remainingMonths)
									const currentMode = expandedRow?.batchId === rec.batchId ? expandedRow.mode : null
									const schedule = currentMode === "schedule"
											? generateDepreciationSchedule(rec.unitCost, rec.residualValue, rec.usefulLifeMonths, rec.acquisitionDate)
											: []

										return (
											<>
												<tr key={rec.batchId} className={`transition-colors hover:bg-slate-50/50 ${rec.isFullyDepreciated ? "bg-gray-50/60" : ""}`}>
													{/* Item / Batch */}
													<td className="px-4 py-3">
														<p className="font-medium text-slate-800">{rec.description}</p>
														<p className="text-[11px] text-slate-400">{rec.stockNo}</p>
														{rec.batchNo && <p className="text-[11px] text-slate-400">Batch: {rec.batchNo}</p>}
														<p className="text-[11px] text-slate-400">
															Acquired: {rec.acquisitionDate.toLocaleDateString("en-PH")}
														</p>
													</td>
													{/* Category */}
													<td className="px-4 py-3">
														<span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
															{rec.category}
														</span>
														<p className="mt-1 text-[11px] text-slate-400">{rec.usefulLifeMonths} mos. useful life</p>
													</td>
													{/* Acquisition Cost */}
													<td className="px-4 py-3 text-right">
														<p className="font-mono text-sm font-medium">{formatCurrency(rec.unitCost)}</p>
														<p className="text-[11px] text-slate-400">Residual: {formatCurrency(rec.residualValue)}</p>
													</td>
													{/* Monthly Rate */}
													<td className="px-4 py-3 text-right">
														<p className="font-mono text-sm text-slate-700">{formatCurrency(rec.monthlyRate)}</p>
														<p className="text-[11px] text-slate-400">/ month</p>
													</td>
													{/* Accumulated Depreciation */}
													<td className="px-4 py-3 text-right">
														<p className="font-mono text-sm font-medium text-amber-700">{formatCurrency(rec.accumulatedDepreciation)}</p>
														<div className="mt-1.5">
															<div className="h-1.5 w-full min-w-20 rounded-full bg-gray-200">
																<div
																	className={`h-1.5 rounded-full ${rec.isFullyDepreciated ? "bg-gray-400" : "bg-amber-400"}`}
																	style={{ width: `${Math.min(100, rec.percentDepreciated).toFixed(1)}%` }}
																/>
															</div>
														</div>
													</td>
													{/* Book Value */}
													<td className="px-4 py-3 text-right">
														<p className="font-mono text-sm font-semibold text-slate-800">{formatCurrency(rec.bookValue)}</p>
														{rec.isFullyDepreciated && (
															<p className="text-[11px] text-gray-400">at residual</p>
														)}
													</td>
													{/* Depreciation % */}
													<td className="px-4 py-3">
														<p className="text-sm tabular-nums">{rec.percentDepreciated.toFixed(1)}%</p>
														<p className="text-[11px] text-slate-400">depreciated</p>
													</td>
													{/* Remaining Life */}
													<td className="px-4 py-3">
														<span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${lifeColor.bg} ${lifeColor.text}`}>
															{formatRemainingLife(rec.remainingMonths)}
														</span>
													</td>
													{/* Status */}
													<td className="px-4 py-3 text-center">
														{rec.isFullyDepreciated ? (
															<span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">
																Fully Depreciated
															</span>
														) : rec.remainingMonths <= 6 ? (
															<span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-600">
																Near End
															</span>
														) : rec.remainingMonths <= 12 ? (
															<span className="rounded-full bg-yellow-50 px-2 py-0.5 text-[10px] font-medium text-yellow-700">
																Expiring Soon
															</span>
														) : (
															<span className="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">
																Active
															</span>
														)}
													</td>
												{/* Schedule / Trail toggles */}
												<td className="px-4 py-3 text-center">
													<div className="flex flex-col items-center gap-1">
														<button
															onClick={() => setExpandedRow(currentMode === "schedule" ? null : { batchId: rec.batchId, mode: "schedule" })}
															className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 ${currentMode === "schedule" ? "border-blue-400 bg-blue-50 text-blue-700" : ""}`}
														>
															<HugeiconsIcon icon={currentMode === "schedule" ? ChevronDown : ChevronRight} className="size-3" />
															Schedule
														</button>
														<button
															onClick={() => setExpandedRow(currentMode === "trail" ? null : { batchId: rec.batchId, mode: "trail" })}
															className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 ${currentMode === "trail" ? "border-emerald-400 bg-emerald-50 text-emerald-700" : ""} ${rec.trail.length === 0 ? "opacity-40" : ""}`}
														>
															<HugeiconsIcon icon={currentMode === "trail" ? ChevronDown : ChevronRight} className="size-3" />
															Trail ({rec.trail.length})
														</button>
													</div>
													</td>
												</tr>

												{/* Expandable depreciation schedule / trail */}
												{currentMode !== null && (
																								<tr key={`${rec.batchId}-${currentMode}`}>
																																				<td colSpan={10} className="bg-slate-50 px-6 py-4">
																																																{currentMode === "schedule" && (
																																																												<>
																																																																								<div className="mb-3">
																																																																																				<p className="text-xs font-semibold text-slate-700">
																																																																																																Depreciation Schedule â€” {rec.description}
																																																																																				</p>
																																																																																				<p className="text-[11px] text-slate-400">
																																																																																																{rec.usefulLifeMonths} months Â· Straight-line Â· GAM Volume II Â·
																																																																																																Monthly dep: {formatCurrency(rec.monthlyRate)} Â·
																																																																																																Residual: {formatCurrency(rec.residualValue)}
																																																																																				</p>
																																																																								</div>
																																																																								<div className="overflow-x-auto rounded-md border bg-white">
																																																																																				<table className="min-w-full text-xs">
																																																																																																<thead>
																																																																																																												<tr className="border-b bg-gray-50 text-slate-500">
																																																																																																																								<th className="px-3 py-2 text-left font-semibold">Period</th>
																																																																																																																								<th className="px-3 py-2 text-left font-semibold">Month #</th>
																																																																																																																								<th className="px-3 py-2 text-right font-semibold">Monthly Dep.</th>
																																																																																																																								<th className="px-3 py-2 text-right font-semibold">Accumulated</th>
																																																																																																																								<th className="px-3 py-2 text-right font-semibold">Book Value</th>
																																																																																																																								<th className="px-3 py-2 text-left font-semibold">Note</th>
																																																																																																												</tr>
																																																																																																</thead>
																																																																																																<tbody className="divide-y divide-gray-100">
																																																																																																												{schedule.map((entry: DepreciationScheduleEntry) => {
																																																																																																																								const entryDate = new Date(entry.period + "-01")
																																																																																																																								const isPast = entryDate <= new Date()
																																																																																																																								const isCurrent =
																																																																																																																																				entryDate.getFullYear() === new Date().getFullYear() &&
																																																																																																																																				entryDate.getMonth() === new Date().getMonth()
																																																																																																																								return (
																																																																																																																																				<tr
																																																																																																																																																key={entry.period}
																																																																																																																																																className={`
																																																																																																																																																												${isCurrent ? "bg-blue-50 font-medium" : ""}
																																																																																																																																																												${isPast && !isCurrent ? "text-slate-500" : ""}
																																																																																																																																																												${!isPast ? "text-slate-400" : ""}
																																																																																																																																																`}
																																																																																																																																				>
																																																																																																																																																<td className="px-3 py-1.5 font-mono">{entry.period}</td>
																																																																																																																																																<td className="px-3 py-1.5 tabular-nums">{entry.monthNumber}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono">{formatCurrency(entry.monthlyDepreciation)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono">{formatCurrency(entry.accumulatedDepreciation)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono font-semibold">{formatCurrency(entry.bookValue)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-[10px] text-slate-400">
																																																																																																																																																												{isCurrent ? "â† current period" : ""}
																																																																																																																																																</td>
																																																																																																																																				</tr>
																																																																																																																								)
																																																																																																												})}
																																																																																																</tbody>
																																																																																				</table>
																																																																								</div>
																																																												</>
																																																)}
																																																{currentMode === "trail" && (
																																																												<>
																																																																								<div className="mb-3">
																																																																																				<p className="text-xs font-semibold text-slate-700">
																																																																																																Depreciation Trail â€” {rec.description}
																																																																																				</p>
																																																																																				<p className="text-[11px] text-slate-400">
																																																																																																{rec.trail.length === 0
																																																																																																												? "No trail entries yet â€” trail is recorded each time depreciation is posted."
																																																																																																												: `${rec.trail.length} posted period${rec.trail.length !== 1 ? "s" : ""} Â· most recent first`}
																																																																																				</p>
																																																																								</div>
																																																																								{rec.trail.length === 0 ? (
																																																																																				<p className="text-xs text-slate-400 italic">No entries.</p>
																																																																								) : (
																																																																																				<div className="overflow-x-auto rounded-md border bg-white">
																																																																																																<table className="min-w-full text-xs">
																																																																																																												<thead>
																																																																																																																								<tr className="border-b bg-gray-50 text-slate-500">
																																																																																																																																				<th className="px-3 py-2 text-left font-semibold">Period</th>
																																																																																																																																				<th className="px-3 py-2 text-left font-semibold">Run Date</th>
																																																																																																																																				<th className="px-3 py-2 text-right font-semibold">Monthly Dep.</th>
																																																																																																																																				<th className="px-3 py-2 text-right font-semibold">Accumulated</th>
																																																																																																																																				<th className="px-3 py-2 text-right font-semibold">Book Value</th>
																																																																																																																																				<th className="px-3 py-2 text-left font-semibold">Posted By</th>
																																																																																																																								</tr>
																																																																																																												</thead>
																																																																																																												<tbody className="divide-y divide-gray-100">
																																																																																																																								{[...rec.trail].reverse().map((entry, idx) => (
																																																																																																																																				<tr key={entry.period} className={idx === 0 ? "bg-emerald-50 font-medium" : ""}>
																																																																																																																																																<td className="px-3 py-1.5 font-mono">
																																																																																																																																																												{entry.period}
																																																																																																																																																												{idx === 0 && (
																																																																																																																																																																								<span className="ml-1.5 rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700">latest</span>
																																																																																																																																																												)}
																																																																																																																																																</td>
																																																																																																																																																<td className="px-3 py-1.5 text-slate-500">{new Date(entry.runDate).toLocaleDateString()}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono">{formatCurrency(entry.monthlyDepreciation)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono">{formatCurrency(entry.accumulatedToDate)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-right font-mono font-semibold">{formatCurrency(entry.bookValue)}</td>
																																																																																																																																																<td className="px-3 py-1.5 text-slate-500">{entry.postedBy}</td>
																																																																																																																																				</tr>
																																																																																																																								))}
																																																																																																												</tbody>
																																																																																																</table>
																																																																																				</div>
																																																																								)}
																																																												</>
																																																)}
																																				</td>
																								</tr>
												)}
											</>
										)
									})}
								</tbody>
							</table>
						</div>
					)}
				</div>

			</div>
		</PsmsModulePage>
	)
}
