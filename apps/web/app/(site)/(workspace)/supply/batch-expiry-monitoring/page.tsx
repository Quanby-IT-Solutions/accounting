"use client"

import { useEffect, useMemo, useState } from "react"
import {
	Alert02Icon,
	ChartHistogramIcon,
	File01Icon,
	InformationCircleIcon,
	PackageIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type BatchRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	batchNo: string
	mfgDate: string
	expiryDate: string
	onHand: number
	warehouse: string
	status: BatchStatus
}

type IssueLog = {
	id: string
	itemCode: string
	itemName: string
	requestedQty: number
	issuedQty: number
	shortQty: number
	policy: "FEFO"
	issuedFrom: string[]
	edAt: string
	blockedExpiredLots: number
}

function daysUntil(dateText: string) {
	const now = new Date()
	const end = new Date(dateText)
	const ms = end.getTime() - now.getTime()
	return Math.floor(ms / (1000 * 60 * 60 * 24))
}

function computeStatus(expiryDate: string): BatchStatus {
	const days = daysUntil(expiryDate)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

function getBatchStatus(batch: Pick<BatchRow, "expiryDate" | "status">): BatchStatus {
	const derivedStatus = computeStatus(batch.expiryDate)
	if (batch.status === derivedStatus) return batch.status
	return derivedStatus
}

function statusClassName(status: BatchStatus) {
	if (status === "Healthy")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Near Expiry")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
}

const INITIAL_BATCHES: BatchRow[] = []

export default function Page() {
	const { value: batches, setValue: setBatches } = useGamCollectionState<BatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: INITIAL_BATCHES,
	})
	const { value: logs } = useGamCollectionState<IssueLog[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "issue-logs",
		initialValue: [],
	})
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<BatchStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [error, setError] = useState<string | null>(null)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [receiptForm, setReceiptForm] = useState({
		itemCode: "",
		itemName: "",
		category: "Supplies",
		batchNo: "",
		mfgDate: "",
		expiryDate: "",
		onHand: "0",
		warehouse: "WH-A",
	})

	const visibleBatches = useMemo(() => {
		return batches.filter(batch => {
			const batchStatus = getBatchStatus(batch)
			const matchedStatus = statusFilter === "All" || batchStatus === statusFilter
			const text =
				`${batch.itemCode} ${batch.itemName} ${batch.batchNo} ${batch.warehouse}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [batches, search, statusFilter])

	const summary = useMemo(() => {
		return {
			totalLots: batches.length,
			expired: batches.filter(batch => getBatchStatus(batch) === "Expired").length,
			nearExpiry: batches.filter(batch => getBatchStatus(batch) === "Near Expiry").length,
			onHand: batches.reduce((sum, batch) => sum + batch.onHand, 0),
		}
	}, [batches])
	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(visibleBatches.length / pageSize))
	const currentPage = Math.min(page, totalPages)
	const paginatedBatches = useMemo(() => {
		const start = (currentPage - 1) * pageSize
		return visibleBatches.slice(start, start + pageSize)
	}, [visibleBatches, currentPage, pageSize])

	useEffect(() => {
		const hasStaleStatuses = batches.some(batch => batch.status !== computeStatus(batch.expiryDate))
		if (!hasStaleStatuses) return
		setBatches(prev =>
			prev.map(batch => ({
				...batch,
				status: computeStatus(batch.expiryDate),
			}))
		)
	}, [batches, setBatches])

	function addBatch() {
		setError(null)
		if (
			receiptForm.itemCode.trim().length === 0 ||
			receiptForm.itemName.trim().length === 0 ||
			receiptForm.category.trim().length === 0 ||
			receiptForm.batchNo.trim().length === 0 ||
			receiptForm.mfgDate.trim().length === 0 ||
			receiptForm.expiryDate.trim().length === 0
		) {
			setError("Complete all receipt fields before adding batch.")
			return false
		}

		const qty = Number(receiptForm.onHand)
		if (!Number.isFinite(qty) || qty <= 0) {
			setError("On-hand quantity must be greater than zero.")
			return false
		}

		if (new Date(receiptForm.expiryDate).getTime() <= new Date(receiptForm.mfgDate).getTime()) {
			setError("Expiry date must be later than manufacturing date.")
			return false
		}

		const nextId = `B-${String(batches.length + 1).padStart(4, "0")}`
		const status = computeStatus(receiptForm.expiryDate)
		setBatches(prev => [
			{
				id: nextId,
				itemCode: receiptForm.itemCode.trim(),
				itemName: receiptForm.itemName.trim(),
				category: receiptForm.category,
				batchNo: receiptForm.batchNo.trim(),
				mfgDate: receiptForm.mfgDate,
				expiryDate: receiptForm.expiryDate,
				onHand: qty,
				warehouse: receiptForm.warehouse,
				status,
			},
			...prev,
		])

		setReceiptForm({
			itemCode: "",
			itemName: "",
			category: "Supplies",
			batchNo: "",
			mfgDate: "",
			expiryDate: "",
			onHand: "0",
			warehouse: "WH-A",
		})
		return true
	}

	return (
		<PsmsModulePage
			title="Batch & Expiry Monitoring"
			description="Track lot expiry, enforce FEFO issuance, and block expired stock from normal issuance workflows."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Batch Record"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Batch and Expiry User Stories"
					story="As a Warehouse Officer, I want to track batches and expiry with searchable records so FEFO issuance and expired-lot controls are consistently enforced."
					regulatoryBasis="GAM inventory safeguarding and valuation control requirements."
					acceptanceChecks={[
						"Search and status filter are shown on top of the batch registry table.",
						"Batch records are displayed in a table with lifecycle status.",
						"Create batch action is available in the page header with modal preview.",
					]}
				/>
			}
		>
			<div className="space-y-6">
				{/* Coverage Info Card */}
				<div className="dark:border-border rounded-xl border border-slate-200 bg-linear-to-br from-blue-50 to-indigo-50 p-5 shadow-sm dark:from-blue-950/40 dark:to-indigo-950/40">
					<div className="mb-3 flex items-center gap-2">
						<HugeiconsIcon
							icon={InformationCircleIcon}
							className="size-5 text-blue-600 dark:text-blue-400"
						/>
						<p className="dark:text-foreground text-sm font-semibold text-slate-800">
							System Coverage
						</p>
					</div>
					<ul className="grid gap-2 text-sm text-slate-600 md:grid-cols-2 dark:text-slate-300">
						<li className="flex items-start gap-2">
							<span className="mt-0.5 text-blue-500 dark:text-blue-400">•</span>
							<span>Batch-level receiving fields (lot, mfg date, expiry date, warehouse)</span>
						</li>
						<li className="flex items-start gap-2">
							<span className="mt-0.5 text-blue-500 dark:text-blue-400">•</span>
							<span>Aging and near-expiry visibility</span>
						</li>
						<li className="flex items-start gap-2">
							<span className="mt-0.5 text-blue-500 dark:text-blue-400">•</span>
							<span>FEFO issuance recommendations and expired-lot blocking</span>
						</li>
						<li className="flex items-start gap-2">
							<span className="mt-0.5 text-blue-500 dark:text-blue-400">•</span>
							<span>Issue transaction trace with picked lots and shortages</span>
						</li>
					</ul>
				</div>

				{/* Metrics Grid */}
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					<ModuleMetricCard
						label="Total Lots"
						value={summary.totalLots}
						icon={
							<HugeiconsIcon
								icon={File01Icon}
								className="size-5 text-blue-600 dark:text-blue-400"
							/>
						}
					/>
					<ModuleMetricCard
						label="Near Expiry"
						value={summary.nearExpiry}
						icon={
							<HugeiconsIcon
								icon={ChartHistogramIcon}
								className="size-5 text-amber-600 dark:text-amber-400"
							/>
						}
					/>
					<ModuleMetricCard
						label="Expired Lots"
						value={summary.expired}
						icon={
							<HugeiconsIcon
								icon={Alert02Icon}
								className="size-5 text-rose-600 dark:text-rose-400"
							/>
						}
					/>
					<ModuleMetricCard
						label="Total On-Hand"
						value={summary.onHand}
						icon={
							<HugeiconsIcon
								icon={PackageIcon}
								className="size-5 text-emerald-600 dark:text-emerald-400"
							/>
						}
					/>
				</div>

				{/* Batch Registry Table */}
				<div className="bg-background dark:border-border rounded-xl border border-slate-200 shadow-sm">
					<div className="dark:border-border border-b border-slate-200 p-5">
						<div className="mb-4 flex items-center justify-between">
							<h2 className="dark:text-foreground text-base font-semibold text-slate-800">
								Batch Registry
							</h2>
							<span className="dark:bg-muted/65 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
								{visibleBatches.length} {visibleBatches.length === 1 ? "batch" : "batches"}
							</span>
						</div>
						<div>
							<StepperTabs
								value={statusFilter}
								onValueChange={value => setStatusFilter(value as BatchStatus | "All")}
								items={[
									{ value: "All", label: "All", count: summary.totalLots },
									{
										value: "Healthy",
										label: "Healthy",
										count: Math.max(summary.totalLots - summary.nearExpiry - summary.expired, 0),
									},
									{ value: "Near Expiry", label: "Near Expiry", count: summary.nearExpiry },
									{ value: "Expired", label: "Expired", count: summary.expired },
								]}
							/>
						</div>
						<div className="mt-3">
							<div className="flex-1">
								<input
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search by lot, item, or warehouse..."
									className="dark:border-border w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
						</div>
					</div>

					<RecordTableViewport className="">
						<table className="dark:divide-border min-w-full divide-y divide-slate-200">
							<thead className="bg-muted">
								<tr>
									<th className="px-5 py-3.5 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
										Item Information
									</th>
									<th className="px-5 py-3.5 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
										Batch Details
									</th>
									<th className="px-5 py-3.5 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
										Dates
									</th>
									<th className="px-5 py-3.5 text-right text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
										On Hand
									</th>
									<th className="px-5 py-3.5 text-center text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
										Status
									</th>
								</tr>
							</thead>
							<tbody className="bg-background dark:divide-border divide-y divide-slate-200">
								{paginatedBatches.length === 0 ? (
									<tr>
										<td colSpan={5} className="px-5 py-12 text-center">
											<div className="flex flex-col items-center justify-center text-slate-400">
												<HugeiconsIcon icon={PackageIcon} className="mb-2 size-12" />
												<p className="text-sm font-medium">No batches found</p>
												<p className="text-xs">Try adjusting your search or filter</p>
											</div>
										</td>
									</tr>
								) : (
									paginatedBatches.map(batch => {
										const daysRemaining = daysUntil(batch.expiryDate)
										const batchStatus = getBatchStatus(batch)
										return (
											<tr key={batch.id} className="hover:bg-muted transition-colors">
												<td className="px-5 py-4">
													<p className="dark:text-foreground font-medium text-slate-800">
														{batch.itemName}
													</p>
													<p className="text-xs text-slate-500 dark:text-slate-400">
														{batch.itemCode}
													</p>
												</td>
												<td className="px-5 py-4">
													<p className="font-mono text-sm font-medium text-slate-700 dark:text-slate-300">
														{batch.batchNo}
													</p>
													<p className="text-xs text-slate-500 dark:text-slate-400">
														{batch.warehouse}
													</p>
												</td>
												<td className="px-5 py-4">
													<div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
														<p>
															<span className="text-slate-500 dark:text-slate-400">MFG:</span>{" "}
															<span className="font-medium">{batch.mfgDate}</span>
														</p>
														<p>
															<span className="text-slate-500 dark:text-slate-400">EXP:</span>{" "}
															<span className="font-medium">{batch.expiryDate}</span>
														</p>
														<p
															className={`font-medium ${
																daysRemaining < 0
																	? "text-rose-600 dark:text-rose-400"
																	: daysRemaining <= 30
																		? "text-amber-600 dark:text-amber-400"
																		: "text-emerald-600 dark:text-emerald-400"
															}`}
														>
															{daysRemaining < 0
																? `Expired ${Math.abs(daysRemaining)} days ago`
																: `${daysRemaining} days remaining`}
														</p>
													</div>
												</td>
												<td className="px-5 py-4 text-right">
													<span className="dark:bg-muted/65 inline-flex items-center rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
														{batch.onHand}
													</span>
												</td>
												<td className="px-5 py-4 text-center">
													<span
														className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${statusClassName(batchStatus)}`}
													>
														{batchStatus === "Healthy" && "✓"}
														{batchStatus === "Near Expiry" && "⚠"}
														{batchStatus === "Expired" && "✕"}
														<span>{batchStatus}</span>
													</span>
												</td>
											</tr>
										)
									})
								)}
							</tbody>
						</table>
					</RecordTableViewport>

					<div className="dark:border-border border-t border-slate-200 p-4">
						<ModulePagination
							page={currentPage}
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

				{/* Issuance Audit Trail */}
				<div className="bg-background dark:border-border rounded-xl border border-slate-200 p-6 shadow-sm">
					<div className="mb-4 flex items-center gap-2">
						<HugeiconsIcon
							icon={File01Icon}
							className="size-5 text-slate-600 dark:text-slate-300"
						/>
						<h2 className="dark:text-foreground text-base font-semibold text-slate-800">
							Issuance Audit Trail
						</h2>
					</div>

					{logs.length === 0 ? (
						<div className="bg-muted dark:border-border rounded-lg border border-slate-200 p-8 text-center">
							<p className="text-sm text-slate-500 dark:text-slate-400">
								No issuance logs yet. Issue items using FEFO to see audit trails here.
							</p>
						</div>
					) : (
						<div className="space-y-3">
							{logs.map(log => (
								<div
									key={log.id}
									className="bg-muted dark:border-border dark:hover:bg-muted/65 rounded-lg border border-slate-200 p-4 transition-colors hover:bg-slate-100"
								>
									<div className="mb-2 flex items-start justify-between">
										<div>
											<p className="dark:text-foreground font-mono text-sm font-semibold text-slate-800">
												{log.id}
											</p>
											<p className="text-xs text-slate-500 dark:text-slate-400">
												{log.itemCode} • {log.itemName} • Policy: {log.policy}
											</p>
										</div>
										<p className="text-xs text-slate-500 dark:text-slate-400">
											{new Date(log.edAt).toLocaleDateString("en-PH", {
												year: "numeric",
												month: "short",
												day: "numeric",
												hour: "2-digit",
												minute: "2-digit",
											})}
										</p>
									</div>

									<div className="mb-2 grid grid-cols-3 gap-3 text-xs">
										<div className="rounded-md bg-blue-50 px-3 py-2 dark:bg-blue-950/40">
											<p className="text-blue-600 dark:text-blue-400">Requested</p>
											<p className="font-bold text-blue-700 dark:text-blue-300">
												{log.requestedQty}
											</p>
										</div>
										<div className="rounded-md bg-emerald-50 px-3 py-2 dark:bg-emerald-950/40">
											<p className="text-emerald-600 dark:text-emerald-400">Issued</p>
											<p className="font-bold text-emerald-700 dark:text-emerald-300">
												{log.issuedQty}
											</p>
										</div>
										<div className="rounded-md bg-amber-50 px-3 py-2 dark:bg-amber-950/40">
											<p className="text-amber-600 dark:text-amber-400">Short</p>
											<p className="font-bold text-amber-700 dark:text-amber-300">{log.shortQty}</p>
										</div>
									</div>

									<div className="space-y-1 text-xs">
										<p className="text-slate-600 dark:text-slate-300">
											<span className="font-medium">Picked lots:</span>{" "}
											{log.issuedFrom.length > 0 ? (
												<span className="text-slate-700 dark:text-slate-300">
													{log.issuedFrom.join(", ")}
												</span>
											) : (
												<span className="text-slate-400">none</span>
											)}
										</p>
										{log.blockedExpiredLots > 0 && (
											<p className="text-rose-600 dark:text-rose-400">
												<span className="font-medium">⚠ Blocked expired lots:</span>{" "}
												{log.blockedExpiredLots}
											</p>
										)}
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Batch Record"
				description="Record a new batch with manufacturing and expiry information for inventory tracking."
				createLabel="Create Batch"
				error={error}
				onCreate={() => {
					if (addBatch()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="space-y-4">
						<div className="grid gap-4 md:grid-cols-2">
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Item Code <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<input
									value={receiptForm.itemCode}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, itemCode: event.target.value }))
									}
									placeholder="e.g., INV-0001"
									className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Item Name <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<input
									value={receiptForm.itemName}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, itemName: event.target.value }))
									}
									placeholder="e.g., Medical Supplies"
									className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
						</div>

						<div>
							<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
								Category <span className="text-rose-500 dark:text-rose-400">*</span>
							</label>
							<select
								value={receiptForm.category}
								onChange={event =>
									setReceiptForm(prev => ({ ...prev, category: event.target.value }))
								}
								className="bg-background dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
							>
								<option value="Supplies">Supplies</option>
								<option value="Semi-Expendable">Semi-Expendable</option>
								<option value="PPE">PPE (Property, Plant & Equipment)</option>
							</select>
						</div>

						<div className="grid gap-4 md:grid-cols-2">
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Batch Number <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<input
									value={receiptForm.batchNo}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, batchNo: event.target.value }))
									}
									placeholder="e.g., BATCH-2026-001"
									className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Warehouse <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<select
									value={receiptForm.warehouse}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, warehouse: event.target.value }))
									}
									className="bg-background dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								>
									<option>WH-A</option>
									<option>WH-B</option>
									<option>WH-C</option>
								</select>
							</div>
						</div>

						<div className="grid gap-4 md:grid-cols-2">
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Manufacturing Date <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<input
									type="date"
									value={receiptForm.mfgDate}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, mfgDate: event.target.value }))
									}
									className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
							<div>
								<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
									Expiry Date <span className="text-rose-500 dark:text-rose-400">*</span>
								</label>
								<input
									type="date"
									value={receiptForm.expiryDate}
									onChange={event =>
										setReceiptForm(prev => ({ ...prev, expiryDate: event.target.value }))
									}
									className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
								/>
							</div>
						</div>

						<div>
							<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
								On Hand Quantity <span className="text-rose-500 dark:text-rose-400">*</span>
							</label>
							<input
								type="number"
								min={0}
								value={receiptForm.onHand}
								onChange={event =>
									setReceiptForm(prev => ({ ...prev, onHand: event.target.value }))
								}
								placeholder="Enter quantity"
								className="dark:border-border w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm shadow-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:focus:ring-blue-800"
							/>
						</div>
					</div>
				}
				preview={
					<div className="space-y-4">
						<div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-950/40">
							<p className="text-xs text-blue-700 dark:text-blue-300">
								Preview updates as you edit. The computed status is based on the expiry date.
							</p>
						</div>

						<div className="bg-background dark:border-border rounded-xl border-2 border-slate-200 p-6 shadow-lg">
							<div className="dark:border-border mb-6 border-b border-slate-200 pb-4">
								<h4 className="dark:text-foreground text-center text-2xl font-bold text-slate-800">
									BATCH RECEIPT
								</h4>
								<p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
									Inventory Tracking Document
								</p>
							</div>

							<div className="space-y-3 text-sm">
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Item Code:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.itemCode || "—"}
									</span>
								</div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Item Name:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.itemName || "—"}
									</span>
								</div>{" "}
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Category:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.category || "—"}
									</span>
								</div>{" "}
								<div className="dark:border-border my-3 border-t border-slate-200"></div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Batch No:
									</span>
									<span className="dark:text-foreground col-span-2 font-mono text-slate-800">
										{receiptForm.batchNo || "—"}
									</span>
								</div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Warehouse:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.warehouse || "—"}
									</span>
								</div>
								<div className="dark:border-border my-3 border-t border-slate-200"></div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										MFG Date:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.mfgDate || "—"}
									</span>
								</div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Expiry Date:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.expiryDate || "—"}
									</span>
								</div>
								<div className="dark:border-border my-3 border-t border-slate-200"></div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">
										Quantity:
									</span>
									<span className="dark:text-foreground col-span-2 text-slate-800">
										{receiptForm.onHand || "0"} units
									</span>
								</div>
								<div className="grid grid-cols-3 gap-2">
									<span className="font-semibold text-slate-600 dark:text-slate-300">Status:</span>
									<span className="col-span-2">
										{receiptForm.expiryDate ? (
											<span
												className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClassName(computeStatus(receiptForm.expiryDate))}`}
											>
												{computeStatus(receiptForm.expiryDate)}
											</span>
										) : (
											<span className="text-slate-400">—</span>
										)}
									</span>
								</div>
							</div>

							<div className="dark:border-border mt-6 border-t border-slate-200 pt-4">
								<p className="text-center text-xs text-slate-400">
									Document generated on {new Date().toLocaleDateString("en-PH")}
								</p>
							</div>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
