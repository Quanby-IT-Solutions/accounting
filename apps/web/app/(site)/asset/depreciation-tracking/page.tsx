"use client"

import { useEffect, useMemo, useState } from "react"
import { Money03Icon, NoteIcon, ReceiptDollarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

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

const INITIAL_ASSETS: DepAsset[] = [
	{
		id: "1",
		propertyNo: "PPE-OE-2024-001",
		assetName: "Air Conditioner - Split Type",
		category: "Office Equipment",
		method: "Straight Line",
		usefulLifeYears: 8,
		acquisitionCost: 32000,
		residualValue: 2000,
		startDate: "2024-09-01",
		accumulatedDepreciation: 5000,
		bookValue: 27000,
		status: "Active",
	},
	{
		id: "2",
		propertyNo: "PPE-IT-2024-017",
		assetName: "Laptop Computer",
		category: "ICT Equipment",
		method: "Straight Line",
		usefulLifeYears: 4,
		acquisitionCost: 65000,
		residualValue: 5000,
		startDate: "2024-10-01",
		accumulatedDepreciation: 15000,
		bookValue: 50000,
		status: "Active",
	},
]

function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
}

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

	const periodLocked = lockedPeriods.includes(period)

	const visibleAssets = useMemo(() => {
		return assets.filter(asset => {
			const text = `${asset.propertyNo} ${asset.assetName} ${asset.category}`.toLowerCase()
			return search.trim().length === 0 || text.includes(search.toLowerCase())
		})
	}, [assets, search])
	const pageSize = 8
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
			{ acquisition: 0, accumulated: 0, book: 0 },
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
			}),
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
				const nextAccumulated = Math.min(maxDepreciable, Math.max(0, asset.accumulatedDepreciation + delta))
				return {
					...asset,
					accumulatedDepreciation: nextAccumulated,
					bookValue: Math.max(asset.residualValue, asset.acquisitionCost - nextAccumulated),
				}
			}),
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
				<div className="rounded-lg border bg-white p-4">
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
							Period State: <span className={periodLocked ? "text-emerald-700" : "text-amber-700"}>{periodLocked ? "Locked" : "Open"}</span>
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
						<button onClick={runDepreciation} className="rounded-md bg-primary px-3 py-2 text-sm text-white">
							Run Depreciation
						</button>
						<button onClick={lockPeriod} className="rounded-md border px-3 py-2 text-sm">
							Lock Period
						</button>
						<button onClick={unlockPeriod} className="rounded-md border px-3 py-2 text-sm">
							Unlock Period
						</button>
						<button onClick={() => logExport("PDF")} className="rounded-md border px-3 py-2 text-sm">
							Export PDF
						</button>
						<button onClick={() => logExport("XLSX")} className="rounded-md border px-3 py-2 text-sm">
							Export XLSX
						</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
				</div>

				<div className="rounded-lg border bg-white p-4">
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
							onChange={event => setAdjustment(prev => ({ ...prev, type: event.target.value as AdjustmentType }))}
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
							onChange={event => setAdjustment(prev => ({ ...prev, approvedBy: event.target.value }))}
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
						<button onClick={applyAdjustment} className="rounded-md bg-primary px-3 py-2 text-sm text-white">
							Apply Adjustment
						</button>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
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
											<p className="text-xs text-muted-foreground">{asset.propertyNo}</p>
											<p className="text-xs text-muted-foreground">Start: {asset.startDate}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>{asset.method}</p>
											<p>{asset.usefulLifeYears} years</p>
											<p>{asset.category}</p>
										</td>
										<td className="px-3 py-2 text-right">{formatCurrency(asset.acquisitionCost)}</td>
										<td className="px-3 py-2 text-right">{formatCurrency(asset.accumulatedDepreciation)}</td>
										<td className="px-3 py-2 text-right">{formatCurrency(asset.bookValue)}</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">{formatCurrency(getMonthlyDepreciation(asset))}</td>
									</tr>
								))}
							</tbody>
						</table>
						<ModulePagination page={assetsPage} totalPages={assetsTotalPages} onPageChange={setAssetsPage} />
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<h2 className="text-sm font-semibold">Run History</h2>
						<div className="mt-2 space-y-2 text-xs">
							{runs.length === 0 && <p className="text-muted-foreground">No depreciation runs yet.</p>}
							{paginatedRuns.map(run => (
								<div key={run.id} className="rounded-md border p-2">
									<p className="font-medium">{run.id}</p>
									<p className="text-muted-foreground">Period: {run.period}</p>
									<p className="text-muted-foreground">Assets: {run.assetCount}</p>
									<p className="text-muted-foreground">Total Dep: {formatCurrency(run.totalDepreciation)}</p>
									<p className="text-muted-foreground">Run Date: {formatDateTime(run.runDate)}</p>
									<p className="text-muted-foreground">Posted By: {run.postedBy}</p>
									<p className={run.locked ? "text-emerald-700" : "text-amber-700"}>{run.locked ? "Locked" : "Open"}</p>
								</div>
							))}
						</div>
						<ModulePagination page={runsPage} totalPages={runsTotalPages} onPageChange={setRunsPage} />
					</div>
					<div className="rounded-lg border bg-white p-4">
						<h2 className="text-sm font-semibold">Export Trail</h2>
						<div className="mt-2 space-y-2 text-xs">
							{exportTrail.length === 0 && <p className="text-muted-foreground">No exports yet.</p>}
							{exportTrail.map(entry => (
								<div key={entry} className="rounded-md border p-2 text-muted-foreground">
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
							onChange={event => setCreateForm(prev => ({ ...prev, propertyNo: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property number"
						/>
						<input
							value={createForm.assetName}
							onChange={event => setCreateForm(prev => ({ ...prev, assetName: event.target.value }))}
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
							onChange={event => setCreateForm(prev => ({ ...prev, usefulLifeYears: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Useful life (years)"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={createForm.acquisitionCost}
							onChange={event => setCreateForm(prev => ({ ...prev, acquisitionCost: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Acquisition cost"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={createForm.residualValue}
							onChange={event => setCreateForm(prev => ({ ...prev, residualValue: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Residual value"
						/>
						<input
							type="date"
							value={createForm.startDate}
							onChange={event => setCreateForm(prev => ({ ...prev, startDate: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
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
												(Number(createForm.usefulLifeYears) * 12),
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
