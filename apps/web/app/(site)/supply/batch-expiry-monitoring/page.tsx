"use client"

import { useEffect, useMemo, useState } from "react"
import { Alert02Icon, ChartHistogramIcon, File01Icon, PackageIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type BatchRow = {
	id: string
	itemCode: string
	itemName: string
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

function statusClassName(status: BatchStatus) {
	if (status === "Healthy") return "bg-emerald-100 text-emerald-700"
	if (status === "Near Expiry") return "bg-amber-100 text-amber-700"
	return "bg-rose-100 text-rose-700"
}

const INITIAL_BATCHES: BatchRow[] = [
	{
		id: "B-0001",
		itemCode: "INV-0004",
		itemName: "Bond Paper A4",
		batchNo: "PAPR-2404-A",
		mfgDate: "2025-10-01",
		expiryDate: "2026-11-01",
		onHand: 280,
		warehouse: "WH-A",
		status: computeStatus("2026-11-01"),
	},
	{
		id: "B-0002",
		itemCode: "INV-0010",
		itemName: "Printer Ink",
		batchNo: "INK-2502-C",
		mfgDate: "2025-02-20",
		expiryDate: "2026-04-10",
		onHand: 24,
		warehouse: "WH-A",
		status: computeStatus("2026-04-10"),
	},
	{
		id: "B-0003",
		itemCode: "INV-0010",
		itemName: "Printer Ink",
		batchNo: "INK-2410-B",
		mfgDate: "2024-10-14",
		expiryDate: "2026-03-01",
		onHand: 8,
		warehouse: "WH-A",
		status: computeStatus("2026-03-01"),
	},
]

export default function Page() {
	const { value: batches, setValue: setBatches } = useGamCollectionState<BatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: INITIAL_BATCHES,
	})
	const { value: logs, setValue: setLogs } = useGamCollectionState<IssueLog[]>({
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
		batchNo: "",
		mfgDate: "",
		expiryDate: "",
		onHand: "0",
		warehouse: "WH-A",
	})
	const [issueForm, setIssueForm] = useState({
		itemCode: "INV-0010",
		requestedQty: "1",
	})

	const visibleBatches = useMemo(() => {
		return batches.filter(batch => {
			const matchedStatus = statusFilter === "All" || batch.status === statusFilter
			const text = `${batch.itemCode} ${batch.itemName} ${batch.batchNo} ${batch.warehouse}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [batches, search, statusFilter])

	const summary = useMemo(() => {
		return {
			totalLots: batches.length,
			expired: batches.filter(batch => batch.status === "Expired").length,
			nearExpiry: batches.filter(batch => batch.status === "Near Expiry").length,
			onHand: batches.reduce((sum, batch) => sum + batch.onHand, 0),
		}
	}, [batches])
	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(visibleBatches.length / pageSize))
	const paginatedBatches = useMemo(() => {
		const start = (page - 1) * pageSize
		return visibleBatches.slice(start, start + pageSize)
	}, [visibleBatches, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	const fefoSuggestions = useMemo(() => {
		return [...batches]
			.filter(batch => batch.status !== "Expired" && batch.onHand > 0)
			.sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
			.slice(0, 5)
	}, [batches])

	function addBatch() {
		setError(null)
		if (
			receiptForm.itemCode.trim().length === 0 ||
			receiptForm.itemName.trim().length === 0 ||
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
			batchNo: "",
			mfgDate: "",
			expiryDate: "",
			onHand: "0",
			warehouse: "WH-A",
		})
		return true
	}

	function issueUsingFefo() {
		setError(null)
		const requestedQty = Number(issueForm.requestedQty)
		if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
			setError("Requested quantity must be greater than zero.")
			return
		}

		const candidates = batches
			.map((batch, index) => ({ batch, index }))
			.filter(entry => entry.batch.itemCode === issueForm.itemCode)
			.sort((a, b) => new Date(a.batch.expiryDate).getTime() - new Date(b.batch.expiryDate).getTime())

		const expiredLots = candidates.filter(entry => entry.batch.status === "Expired").length
		const usable = candidates.filter(entry => entry.batch.status !== "Expired" && entry.batch.onHand > 0)

		let remaining = requestedQty
		const picked: { index: number; qty: number; ref: string }[] = []

		for (const entry of usable) {
			if (remaining <= 0) break
			const qty = Math.min(remaining, entry.batch.onHand)
			if (qty > 0) {
				picked.push({ index: entry.index, qty, ref: `${entry.batch.batchNo}(${qty})` })
				remaining -= qty
			}
		}

		const issuedQty = requestedQty - remaining
		if (issuedQty === 0) {
			setError("No available non-expired stock for the selected item.")
			return
		}

		setBatches(prev =>
			prev.map((batch, index) => {
				const pickedLot = picked.find(item => item.index === index)
				if (!pickedLot) return batch
				const nextOnHand = batch.onHand - pickedLot.qty
				return {
					...batch,
					onHand: nextOnHand,
					status: computeStatus(batch.expiryDate),
				}
			}),
		)

		setLogs(prev => [
			{
				id: `ISSUE-${String(prev.length + 1).padStart(4, "0")}`,
				itemCode: issueForm.itemCode,
				itemName: batches.find(batch => batch.itemCode === issueForm.itemCode)?.itemName ?? "Unknown",
				requestedQty,
				issuedQty,
				shortQty: remaining,
				policy: "FEFO",
				issuedFrom: picked.map(item => item.ref),
				edAt: new Date().toISOString(),
				blockedExpiredLots: expiredLots,
			},
			...prev,
		])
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
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<p className="text-sm font-medium">Coverage</p>
					<ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
						<li>Batch-level receiving fields (lot, mfg date, expiry date, warehouse).</li>
						<li>Aging and near-expiry visibility.</li>
						<li>FEFO issuance recommendations and expired-lot blocking.</li>
						<li>Issue transaction trace with picked lots and shortages.</li>
					</ul>
				</div>

				<div className="psms-stats-grid grid gap-4 lg:grid-cols-4">
					<ModuleMetricCard
						label="Total Lots"
						value={summary.totalLots}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Near Expiry"
						value={summary.nearExpiry}
						icon={<HugeiconsIcon icon={ChartHistogramIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Expired Lots"
						value={summary.expired}
						icon={<HugeiconsIcon icon={Alert02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total On-Hand"
						value={summary.onHand}
						icon={<HugeiconsIcon icon={PackageIcon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<h2 className="mb-3 text-sm font-semibold">Issue with FEFO</h2>
					<div className="grid gap-2 md:grid-cols-3">
						<select value={issueForm.itemCode} onChange={event => setIssueForm(prev => ({ ...prev, itemCode: event.target.value }))} className="rounded-md border px-3 py-2 text-sm">
							{[...new Set(batches.map(batch => batch.itemCode))].map(code => (
								<option key={code} value={code}>{code}</option>
							))}
						</select>
						<input type="number" min={1} value={issueForm.requestedQty} onChange={event => setIssueForm(prev => ({ ...prev, requestedQty: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Requested qty" />
						<button onClick={issueUsingFefo} className="rounded-md border px-3 py-2 text-sm">Issue Now (FEFO)</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
					<div className="mt-3 rounded-md border p-3 text-xs">
						<p className="font-medium">FEFO Suggestions</p>
						{fefoSuggestions.length === 0 && <p className="text-muted-foreground">No available non-expired lots.</p>}
						{fefoSuggestions.map(item => (
							<p key={item.id} className="text-muted-foreground">
								{item.itemCode} • {item.batchNo} • exp {item.expiryDate} • on-hand {item.onHand}
							</p>
						))}
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-3 flex items-center justify-between">
						<h2 className="text-sm font-semibold">Batch Registry</h2>
						<div className="flex gap-2">
							<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search lot/item/warehouse" className="rounded-md border px-3 py-2 text-sm" />
							<select
								value={statusFilter}
								onChange={event => setStatusFilter(event.target.value as BatchStatus | "All")}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="All">All status</option>
								<option value="Healthy">Healthy</option>
								<option value="Near Expiry">Near Expiry</option>
								<option value="Expired">Expired</option>
							</select>
						</div>
					</div>
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Batch</th>
									<th className="px-3 py-2 text-left">MFG/EXP</th>
									<th className="px-3 py-2 text-right">On Hand</th>
									<th className="px-3 py-2 text-left">Status</th>
								</tr>
							</thead>
							<tbody>
								{paginatedBatches.map(batch => (
									<tr key={batch.id} className="border-b">
										<td className="px-3 py-2">
											<p>{batch.itemName}</p>
											<p className="text-xs text-muted-foreground">{batch.itemCode}</p>
										</td>
										<td className="px-3 py-2">
											<p>{batch.batchNo}</p>
											<p className="text-xs text-muted-foreground">{batch.warehouse}</p>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">
											<p>MFG: {batch.mfgDate}</p>
											<p>EXP: {batch.expiryDate}</p>
											<p>{daysUntil(batch.expiryDate)} day(s) remaining</p>
										</td>
										<td className="px-3 py-2 text-right">{batch.onHand}</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(batch.status)}`}>{batch.status}</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<h2 className="mb-3 text-sm font-semibold">Issuance Audit Trail</h2>
					<div className="space-y-2 text-xs">
						{logs.length === 0 && <p className="text-muted-foreground">No issuance logs yet.</p>}
						{logs.map(log => (
							<div key={log.id} className="rounded-md border p-2">
								<p className="font-medium">{log.id} • {log.itemCode} • policy {log.policy}</p>
								<p className="text-muted-foreground">Requested {log.requestedQty} | Issued {log.issuedQty} | Short {log.shortQty}</p>
								<p className="text-muted-foreground">Picked lots: {log.issuedFrom.join(", ") || "none"}</p>
								<p className="text-muted-foreground">Blocked expired lots: {log.blockedExpiredLots}</p>
								<p className="text-muted-foreground">{new Date(log.edAt).toLocaleString("en-PH")}</p>
							</div>
						))}
					</div>
				</div>

			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Batch Record"
				description="Left side is batch form, right side is document preview."
				createLabel="Create Batch"
				error={error}
				onCreate={() => {
					if (addBatch()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-3 md:grid-cols-2">
						<input value={receiptForm.itemCode} onChange={event => setReceiptForm(prev => ({ ...prev, itemCode: event.target.value }))} placeholder="Item code" className="rounded-md border px-3 py-2 text-sm" />
						<input value={receiptForm.itemName} onChange={event => setReceiptForm(prev => ({ ...prev, itemName: event.target.value }))} placeholder="Item name" className="rounded-md border px-3 py-2 text-sm" />
						<input value={receiptForm.batchNo} onChange={event => setReceiptForm(prev => ({ ...prev, batchNo: event.target.value }))} placeholder="Batch number" className="rounded-md border px-3 py-2 text-sm" />
						<select value={receiptForm.warehouse} onChange={event => setReceiptForm(prev => ({ ...prev, warehouse: event.target.value }))} className="rounded-md border px-3 py-2 text-sm">
							<option>WH-A</option>
							<option>WH-B</option>
						</select>
						<input type="date" value={receiptForm.mfgDate} onChange={event => setReceiptForm(prev => ({ ...prev, mfgDate: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" />
						<input type="date" value={receiptForm.expiryDate} onChange={event => setReceiptForm(prev => ({ ...prev, expiryDate: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" />
						<input type="number" min={0} value={receiptForm.onHand} onChange={event => setReceiptForm(prev => ({ ...prev, onHand: event.target.value }))} placeholder="On hand qty" className="rounded-md border px-3 py-2 text-sm" />
					</div>
				}
				preview={
					<div>
						<p className="mb-3 text-xs text-muted-foreground">Batch receipt preview updates while editing.</p>
						<div className="rounded-md border bg-white p-6 text-xs">
							<h4 className="mb-3 text-center text-2xl font-semibold">BATCH RECEIPT</h4>
							<p><span className="font-semibold">Item:</span> {receiptForm.itemCode || "-"} / {receiptForm.itemName || "-"}</p>
							<p><span className="font-semibold">Batch No:</span> {receiptForm.batchNo || "-"}</p>
							<p><span className="font-semibold">Warehouse:</span> {receiptForm.warehouse || "-"}</p>
							<p><span className="font-semibold">MFG Date:</span> {receiptForm.mfgDate || "-"}</p>
							<p><span className="font-semibold">Expiry Date:</span> {receiptForm.expiryDate || "-"}</p>
							<p><span className="font-semibold">Quantity:</span> {receiptForm.onHand || "0"}</p>
							<p><span className="font-semibold">Computed Status:</span> {receiptForm.expiryDate ? computeStatus(receiptForm.expiryDate) : "-"}</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
