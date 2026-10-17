"use client"

import { useEffect, useMemo, useState } from "react"
import {
	ChevronDown,
	ChevronRight,
	Money03Icon,
	NoteIcon,
	ReceiptDollarIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	useBulkUpdateDepreciationMutation,
	useDepreciableBatchesQuery,
} from "@/features/gam/inventory-batches/api/use-inventory-batches"
import {
	calculateDepreciation,
	formatCurrency,
	formatRemainingLife,
	generateDepreciationSchedule,
	getRemainingLifeColor,
	type DepreciationScheduleEntry,
} from "@/lib/depreciation-calculator"
import { getStandardUsefulLife, isDepreciable } from "@/lib/gam-useful-life-standards"

type DepAsset = {
	id: string
	propertyNo: string
	assetName: string
	category: string
	method: "Straight Line"
	usefulLifeYears: number
	acquisitionCost: number
	residualValue: number
	startDate: string
	accumulatedDepreciation: number
	bookValue: number
	status: "Active" | "Disposed"
}

type TrailEntry = {
	period: string
	runDate: string
	monthlyDepreciation: number
	accumulatedToDate: number
	bookValue: number
	postedBy: string
}

/**
 * Computed depreciation record derived from inventory batch + item data
 * Used for automated depreciation display (Requirement 2.10)
 */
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
	// Computed values
	monthlyRate: number
	accumulatedDepreciation: number
	bookValue: number
	remainingMonths: number
	percentDepreciated: number
	isFullyDepreciated: boolean
	// Stored values from database (for comparison)
	storedAccumulated: number
	storedBookValue: number
	trail: TrailEntry[]
}

type DepRun = {
	id: string
	period: string
	runDate: string
	postedBy: string
	assetCount: number
	totalDepreciation: number
	locked: boolean
}

type AdjustmentType = "Increase Depreciation" | "Decrease Depreciation"

const INITIAL_ASSETS: DepAsset[] = []

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function getMonthlyDepreciation(asset: DepAsset) {
	const depreciable = asset.acquisitionCost - asset.residualValue
	return depreciable / (asset.usefulLifeYears * 12)
}

export default function Page() {
	const { value: assets, setValue: setAssets } = useGamCollectionState<DepAsset[]>({
		moduleKey: "asset-depreciation-tracking",
		collectionKey: "assets",
		initialValue: INITIAL_ASSETS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [period, setPeriod] = useState("2026-06")
	const [assetsPage, setAssetsPage] = useState(1)
	const [runsPage, setRunsPage] = useState(1)
	const { value: runs, setValue: setRuns } = useGamCollectionState<DepRun[]>({
		moduleKey: "asset-depreciation-tracking",
		collectionKey: "runs",
		initialValue: [],
	})
	const { value: lockedPeriods, setValue: setLockedPeriods } = useGamCollectionState<string[]>({
		moduleKey: "asset-depreciation-tracking",
		collectionKey: "locked-periods",
		initialValue: [],
	})
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [adjustment, setAdjustment] = useState({
		assetId: INITIAL_ASSETS[0]?.id ?? "",
		type: "Increase Depreciation" as AdjustmentType,
		amount: "0",
		reason: "",
		approvedBy: "",
	})
	const [createForm, setCreateForm] = useState({
		propertyNo: "",
		assetName: "",
		category: "",
		usefulLifeYears: "5",
		acquisitionCost: "0",
		residualValue: "0",
		startDate: new Date().toISOString().slice(0, 10),
	})
	const { value: exportTrail, setValue: setExportTrail } = useGamCollectionState<string[]>({
		moduleKey: "asset-depreciation-tracking",
		collectionKey: "export-trail",
		initialValue: [],
	})

	// ── Inventory Batch Depreciation (Requirement 2.10) ──────────────────────
	const { data: inventoryBatches, isLoading: batchesLoading } = useDepreciableBatchesQuery()
	const bulkUpdateDepreciation = useBulkUpdateDepreciationMutation()
	const [expandedRow, setExpandedRow] = useState<{
		batchId: number
		mode: "schedule" | "trail"
	} | null>(null)
	const [batchesAutoRanAt, setBatchesAutoRanAt] = useState<string | null>(null)

	/**
	 * Compute depreciation for all inventory batches fetched from the database.
	 * Calculates current accumulated depreciation and book value based on
	 * acquisition date and estimated useful life (GAM straight-line method).
	 */
	const computedBatchRecords = useMemo<ComputedDepRecord[]>(() => {
		if (!inventoryBatches) return []

		return inventoryBatches
			.filter(batch => {
				// Only process batches that have required fields
				if (!batch.acquisitionDate) return false
				if (!batch.estimatedUsefulLifeMonths || batch.estimatedUsefulLifeMonths <= 0) return false
				if (Number(batch.unitCost) <= 0) return false
				return true
			})
			.map(batch => {
				const unitCost = Number(batch.unitCost)
				const usefulLifeMonths = batch.estimatedUsefulLifeMonths!
				const acquisitionDate = new Date(batch.acquisitionDate!)
				const residualValue = unitCost * 0.1 // GAM default: 10% salvage value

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

	/**
	 * Auto-calculation effect: runs on page load and whenever batch data changes.
	 * Persists updated depreciation values back to the database if they differ
	 * from stored values (i.e. time has passed since last calculation).
	 */
	useEffect(() => {
		if (!computedBatchRecords.length || bulkUpdateDepreciation.isPending) return

		// Find records where the calculated value differs from the stored value
		const staleRecords = computedBatchRecords.filter(record => {
			const accDiff = Math.abs(record.accumulatedDepreciation - record.storedAccumulated)
			const bvDiff = Math.abs(record.bookValue - record.storedBookValue)
			// Update if difference is more than ₱1 (avoid floating-point noise updates)
			return accDiff > 1 || bvDiff > 1
		})

		if (staleRecords.length === 0) return

		// Persist new values to the database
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

	const batchTotals = useMemo(() => {
		return computedBatchRecords.reduce(
			(acc, rec) => {
				acc.acquisition += rec.unitCost
				acc.accumulated += rec.accumulatedDepreciation
				acc.book += rec.bookValue
				return acc
			},
			{ acquisition: 0, accumulated: 0, book: 0 }
		)
	}, [computedBatchRecords])

	const periodLocked = lockedPeriods.includes(period)

	const visibleAssets = useMemo(() => {
		return assets.filter(asset => {
			const text = `${asset.propertyNo} ${asset.assetName} ${asset.category}`.toLowerCase()
			return search.trim().length === 0 || text.includes(search.toLowerCase())
		})
	}, [assets, search])
	const [pageSize, setPageSize] = useState(10)
	const assetsTotalPages = Math.max(1, Math.ceil(visibleAssets.length / pageSize))
	const paginatedAssets = useMemo(() => {
		const start = (assetsPage - 1) * pageSize
		return visibleAssets.slice(start, start + pageSize)
	}, [visibleAssets, assetsPage])
	const runsTotalPages = Math.max(1, Math.ceil(runs.length / pageSize))
	const paginatedRuns = useMemo(() => {
		const start = (runsPage - 1) * pageSize
		return runs.slice(start, start + pageSize)
	}, [runs, runsPage])
	useEffect(() => {
		if (assetsPage > assetsTotalPages) setAssetsPage(assetsTotalPages)
	}, [assetsPage, assetsTotalPages])
	useEffect(() => {
		if (runsPage > runsTotalPages) setRunsPage(runsTotalPages)
	}, [runsPage, runsTotalPages])

	const totals = useMemo(() => {
		return assets.reduce(
			(acc, asset) => {
				acc.acquisition += asset.acquisitionCost
				acc.accumulated += asset.accumulatedDepreciation
				acc.book += asset.bookValue
				return acc
			},
			{ acquisition: 0, accumulated: 0, book: 0 }
		)
	}, [assets])

	function runDepreciation() {
		setError(null)
		if (periodLocked) {
			setError("Selected period is locked. Reopen before running depreciation.")
			return
		}

		const activeAssets = assets.filter(asset => asset.status === "Active")
		if (activeAssets.length === 0) {
			setError("No active assets available for depreciation run.")
			return
		}

		let totalDep = 0
		setAssets(prev =>
			prev.map(asset => {
				if (asset.status !== "Active") return asset

				const monthly = getMonthlyDepreciation(asset)
				const maxDepreciable = asset.acquisitionCost - asset.residualValue
				const nextAccumulated = Math.min(maxDepreciable, asset.accumulatedDepreciation + monthly)
				const applied = nextAccumulated - asset.accumulatedDepreciation
				totalDep += applied
				return {
					...asset,
					accumulatedDepreciation: nextAccumulated,
					bookValue: Math.max(asset.residualValue, asset.acquisitionCost - nextAccumulated),
				}
			})
		)

		setRuns(prev => [
			{
				id: `DEP-RUN-${String(prev.length + 1).padStart(4, "0")}`,
				period,
				runDate: new Date().toISOString(),
				postedBy: "accounting.staff",
				assetCount: activeAssets.length,
				totalDepreciation: totalDep,
				locked: false,
			},
			...prev,
		])
	}

	function createAssetRecord() {
		setError(null)
		if (
			createForm.propertyNo.trim().length === 0 ||
			createForm.assetName.trim().length === 0 ||
			createForm.category.trim().length === 0 ||
			createForm.startDate.trim().length === 0
		) {
			setError("Complete all required asset fields before creating a depreciation profile.")
			return false
		}

		const usefulLifeYears = Number(createForm.usefulLifeYears)
		const acquisitionCost = Number(createForm.acquisitionCost)
		const residualValue = Number(createForm.residualValue)

		if (!Number.isFinite(usefulLifeYears) || usefulLifeYears <= 0) {
			setError("Useful life must be greater than zero.")
			return false
		}
		if (!Number.isFinite(acquisitionCost) || acquisitionCost <= 0) {
			setError("Acquisition cost must be greater than zero.")
			return false
		}
		if (!Number.isFinite(residualValue) || residualValue < 0 || residualValue >= acquisitionCost) {
			setError("Residual value must be zero or more and less than acquisition cost.")
			return false
		}

		const nextId = String(assets.length + 1)
		setAssets(prev => [
			{
				id: nextId,
				propertyNo: createForm.propertyNo.trim(),
				assetName: createForm.assetName.trim(),
				category: createForm.category.trim(),
				method: "Straight Line",
				usefulLifeYears,
				acquisitionCost,
				residualValue,
				startDate: createForm.startDate,
				accumulatedDepreciation: 0,
				bookValue: acquisitionCost,
				status: "Active",
			},
			...prev,
		])

		setCreateForm({
			propertyNo: "",
			assetName: "",
			category: "",
			usefulLifeYears: "5",
			acquisitionCost: "0",
			residualValue: "0",
			startDate: new Date().toISOString().slice(0, 10),
		})

		return true
	}

	function lockPeriod() {
		if (!periodLocked) {
			setLockedPeriods(prev => [period, ...prev])
			setRuns(prev => prev.map(run => (run.period === period ? { ...run, locked: true } : run)))
		}
	}

	function unlockPeriod() {
		setLockedPeriods(prev => prev.filter(item => item !== period))
		setRuns(prev => prev.map(run => (run.period === period ? { ...run, locked: false } : run)))
	}

	function applyAdjustment() {
		setError(null)
		if (periodLocked) {
			setError("Cannot post adjustments to a locked period.")
			return
		}
		if (adjustment.reason.trim().length < 5 || adjustment.approvedBy.trim().length === 0) {
			setError("Adjustment requires reason and approver.")
			return
		}

		const amount = Number(adjustment.amount)
		if (!Number.isFinite(amount) || amount <= 0) {
			setError("Adjustment amount must be greater than zero.")
			return
		}

		setAssets(prev =>
			prev.map(asset => {
				if (asset.id !== adjustment.assetId) return asset

				const delta = adjustment.type === "Increase Depreciation" ? amount : -amount
				const maxDepreciable = asset.acquisitionCost - asset.residualValue
				const nextAccumulated = Math.min(
					maxDepreciable,
					Math.max(0, asset.accumulatedDepreciation + delta)
				)
				return {
					...asset,
					accumulatedDepreciation: nextAccumulated,
					bookValue: Math.max(asset.residualValue, asset.acquisitionCost - nextAccumulated),
				}
			})
		)

		setRuns(prev => [
			{
				id: `DEP-ADJ-${String(prev.length + 1).padStart(4, "0")}`,
				period,
				runDate: new Date().toISOString(),
				postedBy: `adjustment:${adjustment.approvedBy.trim()}`,
				assetCount: 1,
				totalDepreciation: adjustment.type === "Increase Depreciation" ? amount : -amount,
				locked: periodLocked,
			},
			...prev,
		])

		setAdjustment(prev => ({ ...prev, amount: "0", reason: "", approvedBy: "" }))
	}

	function logExport(format: "PDF" | "XLSX") {
		setExportTrail(prev => [`${new Date().toISOString()} | ${format} | period=${period}`, ...prev])
	}

	return (
		<PsmsModulePage
			title="Asset Depreciation Tracking"
			description="Automated depreciation run and adjustment controls with period lock, run history, and ledger traceability."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Depreciable Asset"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Depreciation Tracking User Stories"
					story="As an Accountant, I want searchable depreciation records and period controls so PPE valuation is accurate and adjustments remain auditable."
					regulatoryBasis="GAM PPE depreciation and period-lock control requirements."
					acceptanceChecks={[
						"Search and period controls are presented before the depreciation table.",
						"Asset depreciation lines are listed in table format.",
						"Create depreciable asset action is in the header with modal preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				{/* ── Automated Inventory Batch Depreciation (Requirement 2.10) ──────── */}
				<div className="bg-background rounded-lg border p-4">
					<div className="mb-3 flex items-center justify-between">
						<div>
							<h2 className="text-sm font-semibold">Automated Inventory Depreciation</h2>
							<p className="text-[11px] text-slate-500 dark:text-slate-400">
								Straight-line method — (Acquisition Cost − Residual) ÷ Useful Life Months · GAM
								Volume II
							</p>
						</div>
						<div className="flex items-center gap-2">
							{batchesLoading && (
								<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
									Loading…
								</span>
							)}
							{bulkUpdateDepreciation.isPending && (
								<span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
									Syncing…
								</span>
							)}
							{batchesAutoRanAt && !bulkUpdateDepreciation.isPending && (
								<span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
									Auto-updated {new Date(batchesAutoRanAt).toLocaleTimeString("en-PH")}
								</span>
							)}
						</div>
					</div>

					{/* Batch totals */}
					<div className="psms-stats-grid mb-3 grid gap-3 md:grid-cols-3">
						<ModuleMetricCard
							label="Total Acquisition Cost"
							value={formatCurrency(batchTotals.acquisition)}
							icon={<HugeiconsIcon icon={Money03Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Accumulated Depreciation"
							value={formatCurrency(batchTotals.accumulated)}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Total Book Value"
							value={formatCurrency(batchTotals.book)}
							icon={<HugeiconsIcon icon={ReceiptDollarIcon} className="size-5" />}
						/>
					</div>

					{/* Help strip */}
					<div className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 dark:border-blue-800 dark:bg-blue-950/40">
						<p className="text-[10px] text-blue-700 dark:text-blue-300">
							💡 Depreciation is automatically calculated each time you open this page.
							Semi-Expendable and PPE items with a defined useful life are included. Residual value
							defaults to 10% of acquisition cost per GAM standards.
						</p>
					</div>

					{computedBatchRecords.length === 0 && !batchesLoading && (
						<p className="text-center text-sm text-slate-400">
							No depreciable inventory batches found. Register Semi-Expendable or PPE items with an
							acquisition date and useful life to see them here.
						</p>
					)}

					{computedBatchRecords.length > 0 && (
						<RecordTableViewport className="">
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Item / Batch</th>
										<th className="px-3 py-2 text-left">Category</th>
										<th className="px-3 py-2 text-right">Acquisition Cost</th>
										<th className="px-3 py-2 text-right">Accumulated Dep.</th>
										<th className="px-3 py-2 text-right">Book Value</th>
										<th className="px-3 py-2 text-left">Remaining Life</th>
										<th className="px-3 py-2 text-left">Status</th>
										<th className="px-3 py-2 text-center">Schedule / Trail</th>
									</tr>
								</thead>
								<tbody className="dark:divide-border divide-y divide-gray-100">
									{computedBatchRecords.map(rec => {
										const lifeColor = getRemainingLifeColor(rec.remainingMonths)
										const currentMode =
											expandedRow?.batchId === rec.batchId ? expandedRow.mode : null
										const schedule =
											currentMode === "schedule"
												? generateDepreciationSchedule(
														rec.unitCost,
														rec.residualValue,
														rec.usefulLifeMonths,
														rec.acquisitionDate
													)
												: []

										return (
											<>
												<tr
													key={rec.batchId}
													className={`border-b ${rec.isFullyDepreciated ? "dark:bg-muted/35 bg-gray-50" : ""}`}
												>
													<td className="px-3 py-2">
														<p className="font-medium">{rec.description}</p>
														<p className="text-[10px] text-slate-400">{rec.stockNo}</p>
														{rec.batchNo && (
															<p className="text-[10px] text-slate-400">Batch: {rec.batchNo}</p>
														)}
														<p className="text-[10px] text-slate-400">
															Acq: {rec.acquisitionDate.toLocaleDateString("en-PH")}
														</p>
													</td>
													<td className="px-3 py-2">
														<span className="dark:bg-muted/65 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
															{rec.category}
														</span>
														<p className="mt-1 text-[10px] text-slate-400">
															{rec.usefulLifeMonths} mos. life
														</p>
														<p className="text-[10px] text-slate-400">
															{formatCurrency(rec.monthlyRate)}/mo
														</p>
													</td>
													<td className="px-3 py-2 text-right font-mono text-xs">
														{formatCurrency(rec.unitCost)}
														<p className="text-[10px] text-slate-400">
															Residual: {formatCurrency(rec.residualValue)}
														</p>
													</td>
													<td className="px-3 py-2 text-right font-mono text-xs">
														{formatCurrency(rec.accumulatedDepreciation)}
														<div className="mt-1">
															<div className="dark:bg-muted h-1.5 w-full rounded-full bg-gray-200">
																<div
																	className={`h-1.5 rounded-full ${rec.isFullyDepreciated ? "bg-gray-400" : "bg-amber-400"}`}
																	style={{
																		width: `${Math.min(100, rec.percentDepreciated).toFixed(1)}%`,
																	}}
																/>
															</div>
															<p className="text-[10px] text-slate-400">
																{rec.percentDepreciated.toFixed(1)}% depreciated
															</p>
														</div>
													</td>
													<td className="px-3 py-2 text-right font-mono text-xs font-semibold">
														{formatCurrency(rec.bookValue)}
														{rec.isFullyDepreciated && (
															<p className="text-[10px] text-gray-400">at residual</p>
														)}
													</td>
													<td className="px-3 py-2">
														<span
															className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${lifeColor.bg} ${lifeColor.text}`}
														>
															{formatRemainingLife(rec.remainingMonths)}
														</span>
													</td>
													<td className="px-3 py-2 text-center">
														{rec.isFullyDepreciated ? (
															<span className="dark:bg-muted/65 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500 dark:text-slate-400">
																Fully Depreciated
															</span>
														) : (
															<span
																className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${rec.remainingMonths <= 0 ? "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400" : rec.remainingMonths <= 12 ? "bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-300" : "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300"}`}
															>
																Active
															</span>
														)}
													</td>
													<td className="px-3 py-2 text-center">
														<div className="flex items-center justify-center gap-1">
															<button
																onClick={() =>
																	setExpandedRow(
																		currentMode === "schedule"
																			? null
																			: { batchId: rec.batchId, mode: "schedule" }
																	)
																}
																className={`hover:bg-muted inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${currentMode === "schedule" ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" : ""}`}
															>
																<HugeiconsIcon
																	icon={currentMode === "schedule" ? ChevronDown : ChevronRight}
																	className="size-3"
																/>
																Schedule
															</button>
															<button
																onClick={() =>
																	setExpandedRow(
																		currentMode === "trail"
																			? null
																			: { batchId: rec.batchId, mode: "trail" }
																	)
																}
																className={`hover:bg-muted inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${currentMode === "trail" ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : ""} ${rec.trail.length === 0 ? "opacity-40" : ""}`}
															>
																<HugeiconsIcon
																	icon={currentMode === "trail" ? ChevronDown : ChevronRight}
																	className="size-3"
																/>
																Trail ({rec.trail.length})
															</button>
														</div>
													</td>
												</tr>
												{/* Expandable depreciation schedule / trail */}
												{currentMode !== null && (
													<tr key={`${rec.batchId}-${currentMode}`}>
														<td colSpan={8} className="bg-muted px-4 py-3">
															{currentMode === "schedule" && (
																<>
																	<div className="mb-2 flex items-center justify-between">
																		<p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
																			Depreciation Schedule — {rec.description}
																			<span className="ml-2 font-normal text-slate-400">
																				({rec.usefulLifeMonths} months · Straight-line · GAM)
																			</span>
																		</p>
																	</div>
																	<div className="overflow-x-auto">
																		<table className="min-w-full text-[10px]">
																			<thead>
																				<tr className="border-b text-slate-500 dark:text-slate-400">
																					<th className="py-1 pr-4 text-left font-medium">
																						Period
																					</th>
																					<th className="py-1 pr-4 text-left font-medium">Month</th>
																					<th className="py-1 pr-4 text-right font-medium">
																						Monthly Dep.
																					</th>
																					<th className="py-1 pr-4 text-right font-medium">
																						Accumulated
																					</th>
																					<th className="py-1 text-right font-medium">
																						Book Value
																					</th>
																				</tr>
																			</thead>
																			<tbody>
																				{schedule.map((entry: DepreciationScheduleEntry) => {
																					const entryDate = new Date(`${entry.period}-01`)
																					const isPast = entryDate <= new Date()
																					const isCurrent =
																						entryDate.getFullYear() === new Date().getFullYear() &&
																						entryDate.getMonth() === new Date().getMonth()
																					return (
																						<tr
																							key={entry.period}
																							className={`border-b ${isCurrent ? "bg-blue-50 font-medium dark:bg-blue-950/40" : isPast ? "text-slate-600 dark:text-slate-300" : "text-slate-400"}`}
																						>
																							<td className="py-1 pr-4 font-mono">
																								{entry.period}
																							</td>
																							<td className="py-1 pr-4">{entry.monthNumber}</td>
																							<td className="py-1 pr-4 text-right font-mono">
																								{formatCurrency(entry.monthlyDepreciation)}
																							</td>
																							<td className="py-1 pr-4 text-right font-mono">
																								{formatCurrency(entry.accumulatedDepreciation)}
																							</td>
																							<td className="py-1 text-right font-mono font-medium">
																								{formatCurrency(entry.bookValue)}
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
																	<div className="mb-2">
																		<p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
																			Depreciation Trail — {rec.description}
																		</p>
																		<p className="text-[10px] text-slate-400">
																			{rec.trail.length === 0
																				? "No trail entries yet."
																				: `${rec.trail.length} posted period${rec.trail.length !== 1 ? "s" : ""} · most recent first`}
																		</p>
																	</div>
																	{rec.trail.length === 0 ? (
																		<p className="text-[10px] text-slate-400 italic">No entries.</p>
																	) : (
																		<div className="overflow-x-auto">
																			<table className="min-w-full text-[10px]">
																				<thead>
																					<tr className="border-b text-slate-500 dark:text-slate-400">
																						<th className="py-1 pr-4 text-left font-medium">
																							Period
																						</th>
																						<th className="py-1 pr-4 text-left font-medium">
																							Run Date
																						</th>
																						<th className="py-1 pr-4 text-right font-medium">
																							Monthly Dep.
																						</th>
																						<th className="py-1 pr-4 text-right font-medium">
																							Accumulated
																						</th>
																						<th className="py-1 pr-4 text-right font-medium">
																							Book Value
																						</th>
																						<th className="py-1 text-left font-medium">
																							Posted By
																						</th>
																					</tr>
																				</thead>
																				<tbody>
																					{[...rec.trail].reverse().map((entry, idx) => (
																						<tr
																							key={entry.period}
																							className={`border-b ${idx === 0 ? "bg-emerald-50 font-medium dark:bg-emerald-950/40" : "text-slate-600 dark:text-slate-300"}`}
																						>
																							<td className="py-1 pr-4 font-mono">
																								{entry.period}
																								{idx === 0 && (
																									<span className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
																										latest
																									</span>
																								)}
																							</td>
																							<td className="py-1 pr-4">
																								{new Date(entry.runDate).toLocaleDateString()}
																							</td>
																							<td className="py-1 pr-4 text-right font-mono">
																								{formatCurrency(entry.monthlyDepreciation)}
																							</td>
																							<td className="py-1 pr-4 text-right font-mono">
																								{formatCurrency(entry.accumulatedToDate)}
																							</td>
																							<td className="py-1 pr-4 text-right font-mono font-medium">
																								{formatCurrency(entry.bookValue)}
																							</td>
																							<td className="py-1 text-slate-500 dark:text-slate-400">
																								{entry.postedBy}
																							</td>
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
						</RecordTableViewport>
					)}
				</div>

				{/* ── Period Controls & Manual Asset Depreciation ─────────────────── */}
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-3 md:grid-cols-4">
						<input
							type="month"
							value={period}
							onChange={event => setPeriod(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Search property no, asset, category"
						/>
						<div className="rounded-md border px-3 py-2 text-sm">
							Period State:{" "}
							<span
								className={
									periodLocked
										? "text-emerald-700 dark:text-emerald-300"
										: "text-amber-700 dark:text-amber-300"
								}
							>
								{periodLocked ? "Locked" : "Open"}
							</span>
						</div>
					</div>

					<div className="psms-stats-grid mt-3 grid gap-3 md:grid-cols-3">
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

					<div className="mt-3 flex flex-wrap gap-2">
						<button
							onClick={runDepreciation}
							className="bg-primary rounded-md px-3 py-2 text-sm text-white"
						>
							Run Depreciation
						</button>
						<button onClick={lockPeriod} className="rounded-md border px-3 py-2 text-sm">
							Lock Period
						</button>
						<button onClick={unlockPeriod} className="rounded-md border px-3 py-2 text-sm">
							Unlock Period
						</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Post Adjustment</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select
							value={adjustment.assetId}
							onChange={event => setAdjustment(prev => ({ ...prev, assetId: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							{assets.map(asset => (
								<option key={asset.id} value={asset.id}>
									{asset.propertyNo} - {asset.assetName}
								</option>
							))}
						</select>
						<select
							value={adjustment.type}
							onChange={event =>
								setAdjustment(prev => ({ ...prev, type: event.target.value as AdjustmentType }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Increase Depreciation">Increase Depreciation</option>
							<option value="Decrease Depreciation">Decrease Depreciation</option>
						</select>
						<input
							type="number"
							min={0}
							step="0.01"
							value={adjustment.amount}
							onChange={event => setAdjustment(prev => ({ ...prev, amount: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Adjustment amount"
						/>
						<input
							value={adjustment.approvedBy}
							onChange={event =>
								setAdjustment(prev => ({ ...prev, approvedBy: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Approved by"
						/>
						<input
							value={adjustment.reason}
							onChange={event => setAdjustment(prev => ({ ...prev, reason: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-4"
							placeholder="Adjustment reason"
						/>
					</div>
					<div className="mt-3">
						<button
							onClick={applyAdjustment}
							className="bg-primary rounded-md px-3 py-2 text-sm text-white"
						>
							Apply Adjustment
						</button>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Asset</th>
										<th className="px-3 py-2 text-left">Method/Life</th>
										<th className="px-3 py-2 text-right">Acquisition</th>
										<th className="px-3 py-2 text-right">Accumulated Dep.</th>
										<th className="px-3 py-2 text-right">Book Value</th>
										<th className="px-3 py-2 text-left">Monthly Dep.</th>
									</tr>
								</thead>
								<tbody>
									{paginatedAssets.map(asset => (
										<tr key={asset.id} className="border-b">
											<td className="px-3 py-2">
												<p>{asset.assetName}</p>
												<p className="text-muted-foreground text-xs">{asset.propertyNo}</p>
												<p className="text-muted-foreground text-xs">Start: {asset.startDate}</p>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<p>{asset.method}</p>
												<p>{asset.usefulLifeYears} years</p>
												<p>{asset.category}</p>
											</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(asset.acquisitionCost)}
											</td>
											<td className="px-3 py-2 text-right">
												{formatCurrency(asset.accumulatedDepreciation)}
											</td>
											<td className="px-3 py-2 text-right">{formatCurrency(asset.bookValue)}</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatCurrency(getMonthlyDepreciation(asset))}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
						<ModulePagination
							page={assetsPage}
							totalPages={assetsTotalPages}
							onPageChange={setAssetsPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setAssetsPage(1)
								setRunsPage(1)
							}}
						/>
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="bg-background rounded-lg border p-4">
						<h2 className="text-sm font-semibold">Run History</h2>
						<div className="mt-2 space-y-2 text-xs">
							{runs.length === 0 && (
								<p className="text-muted-foreground">No depreciation runs yet.</p>
							)}
							{paginatedRuns.map(run => (
								<div key={run.id} className="rounded-md border p-2">
									<p className="font-medium">{run.id}</p>
									<p className="text-muted-foreground">Period: {run.period}</p>
									<p className="text-muted-foreground">Assets: {run.assetCount}</p>
									<p className="text-muted-foreground">
										Total Dep: {formatCurrency(run.totalDepreciation)}
									</p>
									<p className="text-muted-foreground">Run Date: {formatDateTime(run.runDate)}</p>
									<p className="text-muted-foreground">Posted By: {run.postedBy}</p>
									<p
										className={
											run.locked
												? "text-emerald-700 dark:text-emerald-300"
												: "text-amber-700 dark:text-amber-300"
										}
									>
										{run.locked ? "Locked" : "Open"}
									</p>
								</div>
							))}
						</div>
						<ModulePagination
							page={runsPage}
							totalPages={runsTotalPages}
							onPageChange={setRunsPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setAssetsPage(1)
								setRunsPage(1)
							}}
						/>
					</div>
					<div className="bg-background rounded-lg border p-4">
						<h2 className="text-sm font-semibold">Export Trail</h2>
						<div className="mt-2 space-y-2 text-xs">
							{exportTrail.length === 0 && <p className="text-muted-foreground">No exports yet.</p>}
							{exportTrail.map(entry => (
								<div key={entry} className="text-muted-foreground rounded-md border p-2">
									{entry}
								</div>
							))}
						</div>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Depreciable Asset"
				description="Left side is depreciation profile form, right side is ledger card preview."
				createLabel="Create Asset Profile"
				error={error}
				onCreate={() => {
					if (createAssetRecord()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={createForm.propertyNo}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, propertyNo: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property number"
						/>
						<input
							value={createForm.assetName}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, assetName: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Asset name"
						/>
						<input
							value={createForm.category}
							onChange={event => setCreateForm(prev => ({ ...prev, category: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Category"
						/>
						<input
							type="number"
							min={1}
							value={createForm.usefulLifeYears}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, usefulLifeYears: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Useful life (years)"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={createForm.acquisitionCost}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, acquisitionCost: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Acquisition cost"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={createForm.residualValue}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, residualValue: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Residual value"
						/>
						<input
							type="date"
							value={createForm.startDate}
							onChange={event =>
								setCreateForm(prev => ({ ...prev, startDate: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				}
				preview={
					<div className="bg-background rounded-md border p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">PPE LEDGER CARD</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Property No:</span> {createForm.propertyNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Start Date:</span> {createForm.startDate || "-"}
							</p>
							<p>
								<span className="font-semibold">Asset:</span> {createForm.assetName || "-"}
							</p>
							<p>
								<span className="font-semibold">Category:</span> {createForm.category || "-"}
							</p>
							<p>
								<span className="font-semibold">Acquisition:</span>{" "}
								{Number.isFinite(Number(createForm.acquisitionCost))
									? formatCurrency(Number(createForm.acquisitionCost))
									: formatCurrency(0)}
							</p>
							<p>
								<span className="font-semibold">Residual:</span>{" "}
								{Number.isFinite(Number(createForm.residualValue))
									? formatCurrency(Number(createForm.residualValue))
									: formatCurrency(0)}
							</p>
							<p className="md:col-span-2">
								<span className="font-semibold">Estimated Monthly Depreciation:</span>{" "}
								{Number(createForm.usefulLifeYears) > 0 &&
								Number(createForm.acquisitionCost) > Number(createForm.residualValue)
									? formatCurrency(
											(Number(createForm.acquisitionCost) - Number(createForm.residualValue)) /
												(Number(createForm.usefulLifeYears) * 12)
										)
									: formatCurrency(0)}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
