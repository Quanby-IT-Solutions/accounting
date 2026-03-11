"use client"

import { useEffect, useMemo, useState } from "react"
import { Alert02Icon, Invoice01Icon, TaskDone01Icon, ViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type RpciRow = {
	id: string
	itemCode: string
	itemName: string
	warehouse: string
	cardQty: number
	physicalQty: number
	explanation: string
}

type FinalizedRecord = {
	period: string
	fundCluster: string
	approvedBy: string
	finalizedAt: string
	reconciliationNote: string
}

const INITIAL_ROWS: RpciRow[] = [
	{ id: "1", itemCode: "INV-0004", itemName: "Bond Paper A4", warehouse: "WH-A", cardQty: 500, physicalQty: 500, explanation: "" },
	{ id: "2", itemCode: "INV-0010", itemName: "Printer Ink", warehouse: "WH-A", cardQty: 120, physicalQty: 118, explanation: "Two units damaged during storage" },
	{ id: "3", itemCode: "INV-0042", itemName: "Stapler Pin #10", warehouse: "WH-B", cardQty: 240, physicalQty: 260, explanation: "Late posting from prior week issuance reversal" },
]

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

export default function Page() {
	const { value: rows, setValue: setRows } = useGamCollectionState<RpciRow[]>({
		moduleKey: "reports-rpci",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [period, setPeriod] = useState("2026-06")
	const [fundCluster, setFundCluster] = useState("Regular Agency Fund")
	const [page, setPage] = useState(1)
	const [approvedBy, setApprovedBy] = useState("")
	const [reconciliationNote, setReconciliationNote] = useState("")
	const [error, setError] = useState<string | null>(null)
	const { value: finalized, setValue: setFinalized } = useGamCollectionState<FinalizedRecord[]>({
		moduleKey: "reports-rpci",
		collectionKey: "finalized",
		initialValue: [],
	})
	const { value: exportTrail, setValue: setExportTrail } = useGamCollectionState<string[]>({
		moduleKey: "reports-rpci",
		collectionKey: "export-trail",
		initialValue: [],
	})
	const [createForm, setCreateForm] = useState({
		itemCode: "",
		itemName: "",
		warehouse: "WH-A",
		cardQty: "0",
		physicalQty: "0",
		explanation: "",
	})

	const selectedPeriodLocked = finalized.some(item => item.period === period && item.fundCluster === fundCluster)

	const summary = useMemo(() => {
		const totalCard = rows.reduce((sum, row) => sum + row.cardQty, 0)
		const totalPhysical = rows.reduce((sum, row) => sum + row.physicalQty, 0)
		const totalVariance = rows.reduce((sum, row) => sum + (row.physicalQty - row.cardQty), 0)
		const unresolved = rows.filter(row => row.cardQty !== row.physicalQty && row.explanation.trim().length < 5).length

		return {
			totalCard,
			totalPhysical,
			totalVariance,
			unresolved,
		}
	}, [rows])
	const pageSize = 8
	const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return rows.slice(start, start + pageSize)
	}, [rows, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function updatePhysical(id: string, value: string) {
		if (selectedPeriodLocked) return
		const qty = Number(value)
		if (!Number.isFinite(qty) || qty < 0) return
		setRows(prev => prev.map(row => (row.id === id ? { ...row, physicalQty: qty } : row)))
	}

	function updateExplanation(id: string, explanation: string) {
		if (selectedPeriodLocked) return
		setRows(prev => prev.map(row => (row.id === id ? { ...row, explanation } : row)))
	}

	function addCountLine() {
		setError(null)
		if (selectedPeriodLocked) {
			setError("Selected period is locked. Reopen before adding lines.")
			return false
		}
		if (createForm.itemCode.trim().length === 0 || createForm.itemName.trim().length === 0) {
			setError("Item code and item name are required.")
			return false
		}

		const cardQty = Number(createForm.cardQty)
		const physicalQty = Number(createForm.physicalQty)
		if (!Number.isFinite(cardQty) || cardQty < 0 || !Number.isFinite(physicalQty) || physicalQty < 0) {
			setError("Card and physical quantities must be valid non-negative numbers.")
			return false
		}

		setRows(prev => [
			{
				id: String(prev.length + 1),
				itemCode: createForm.itemCode.trim(),
				itemName: createForm.itemName.trim(),
				warehouse: createForm.warehouse,
				cardQty,
				physicalQty,
				explanation: createForm.explanation.trim(),
			},
			...prev,
		])

		setCreateForm({
			itemCode: "",
			itemName: "",
			warehouse: "WH-A",
			cardQty: "0",
			physicalQty: "0",
			explanation: "",
		})
		return true
	}

	function finalizeReport() {
		setError(null)
		if (selectedPeriodLocked) {
			setError("Selected period and fund cluster are already locked.")
			return
		}

		if (approvedBy.trim().length === 0) {
			setError("Approver/signatory is required before finalization.")
			return
		}

		if (reconciliationNote.trim().length < 10) {
			setError("Reconciliation note is required (minimum 10 characters).")
			return
		}

		if (summary.unresolved > 0) {
			setError("All discrepancy rows must include explanation before finalization.")
			return
		}

		setFinalized(prev => [
			{
				period,
				fundCluster,
				approvedBy: approvedBy.trim(),
				finalizedAt: new Date().toISOString(),
				reconciliationNote: reconciliationNote.trim(),
			},
			...prev,
		])
	}

	function reopenPeriod() {
		setFinalized(prev => prev.filter(item => !(item.period === period && item.fundCluster === fundCluster)))
	}

	function exportReport(format: "PDF" | "XLSX") {
		setExportTrail(prev => [
			`${new Date().toISOString()} | ${format} | period=${period} | fund=${fundCluster}`,
			...prev,
		])
	}

	return (
		<PsmsModulePage
			title="RPCI"
			description="Report on the Physical Count of Inventories with discrepancy explanations, finalization lock, and reconciliation controls."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create RPCI Line"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="RPCI User Stories"
					story="As an Inventory Committee member, I want to manage RPCI count lines and reconciliations so period inventory reporting is accurate and auditable."
					regulatoryBasis="GAM Volume II prescribed Report on the Physical Count of Inventories (RPCI)."
					acceptanceChecks={[
						"Search/filter controls are provided with period and fund-cluster context.",
						"Count lines are managed in a table with variance and explanation fields.",
						"Create count line action is available via modal with document preview.",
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
						<select
							value={fundCluster}
							onChange={event => setFundCluster(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>Regular Agency Fund</option>
							<option>Trust Fund</option>
							<option>Special Account</option>
						</select>
						<input
							value={approvedBy}
							onChange={event => setApprovedBy(event.target.value)}
							placeholder="Approved by"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={reconciliationNote}
							onChange={event => setReconciliationNote(event.target.value)}
							placeholder="Reconciliation note"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<div className="psms-stats-grid mt-3 grid gap-3 md:grid-cols-4">
						<ModuleMetricCard
							label="Card Qty Total"
							value={summary.totalCard}
							icon={<HugeiconsIcon icon={Invoice01Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Physical Qty Total"
							value={summary.totalPhysical}
							icon={<HugeiconsIcon icon={ViewIcon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Net Variance"
							value={summary.totalVariance}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Unresolved Discrepancies"
							value={summary.unresolved}
							icon={<HugeiconsIcon icon={Alert02Icon} className="size-5" />}
						/>
					</div>

					<div className="mt-3 flex flex-wrap gap-2">
						<button onClick={finalizeReport} className="rounded-md bg-primary px-3 py-2 text-sm text-white">
							Finalize & Lock Period
						</button>
						<button onClick={reopenPeriod} className="rounded-md border px-3 py-2 text-sm">
							Reopen Selected Period
						</button>
						<button onClick={() => exportReport("PDF")} className="rounded-md border px-3 py-2 text-sm">
							Export PDF
						</button>
						<button onClick={() => exportReport("XLSX")} className="rounded-md border px-3 py-2 text-sm">
							Export XLSX
						</button>
					</div>
					{selectedPeriodLocked && (
						<p className="mt-2 text-xs text-emerald-700">Selected period is locked (finalized). Editing is disabled.</p>
					)}
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Warehouse</th>
									<th className="px-3 py-2 text-right">Card Qty</th>
									<th className="px-3 py-2 text-right">Physical Qty</th>
									<th className="px-3 py-2 text-right">Variance</th>
									<th className="px-3 py-2 text-left">Explanation</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.map(row => {
									const variance = row.physicalQty - row.cardQty
									return (
										<tr key={row.id} className="border-b">
											<td className="px-3 py-2">
												<p>{row.itemName}</p>
												<p className="text-xs text-muted-foreground">{row.itemCode}</p>
											</td>
											<td className="px-3 py-2">{row.warehouse}</td>
											<td className="px-3 py-2 text-right">{row.cardQty}</td>
											<td className="px-3 py-2 text-right">
												<input
													type="number"
													min={0}
													value={row.physicalQty}
													disabled={selectedPeriodLocked}
													onChange={event => updatePhysical(row.id, event.target.value)}
													className="w-24 rounded-md border px-2 py-1 text-right"
												/>
											</td>
											<td className={`px-3 py-2 text-right ${variance === 0 ? "text-emerald-700" : "text-amber-700"}`}>
												{variance}
											</td>
											<td className="px-3 py-2">
												<input
													value={row.explanation}
													disabled={selectedPeriodLocked}
													onChange={event => updateExplanation(row.id, event.target.value)}
													className="w-full min-w-52 rounded-md border px-2 py-1"
													placeholder={variance === 0 ? "No discrepancy" : "Explain variance"}
												/>
											</td>
										</tr>
									)
								})}
							</tbody>
						</table>
						<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<h2 className="text-sm font-semibold">Finalization Log</h2>
						<div className="mt-2 space-y-2 text-xs">
							{finalized.length === 0 && <p className="text-muted-foreground">No finalized periods yet.</p>}
							{finalized.map(item => (
								<div key={`${item.period}-${item.fundCluster}`} className="rounded-md border p-2">
									<p className="font-medium">
										{item.period} • {item.fundCluster}
									</p>
									<p className="text-muted-foreground">Approved by: {item.approvedBy}</p>
									<p className="text-muted-foreground">{formatDateTime(item.finalizedAt)}</p>
									<p className="text-muted-foreground">Note: {item.reconciliationNote}</p>
								</div>
							))}
						</div>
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
				title="Add RPCI Count Line"
				description="Left side is count-line form, right side is RPCI preview."
				createLabel="Add Count Line"
				error={error}
				onCreate={() => {
					if (addCountLine()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={createForm.itemCode}
							onChange={event => setCreateForm(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item code"
						/>
						<input
							value={createForm.itemName}
							onChange={event => setCreateForm(prev => ({ ...prev, itemName: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item name"
						/>
						<select
							value={createForm.warehouse}
							onChange={event => setCreateForm(prev => ({ ...prev, warehouse: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>WH-A</option>
							<option>WH-B</option>
						</select>
						<input
							type="number"
							min={0}
							value={createForm.cardQty}
							onChange={event => setCreateForm(prev => ({ ...prev, cardQty: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Card quantity"
						/>
						<input
							type="number"
							min={0}
							value={createForm.physicalQty}
							onChange={event => setCreateForm(prev => ({ ...prev, physicalQty: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Physical quantity"
						/>
						<input
							value={createForm.explanation}
							onChange={event => setCreateForm(prev => ({ ...prev, explanation: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Variance explanation"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">RPCI SHEET PREVIEW</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Period:</span> {period}
							</p>
							<p>
								<span className="font-semibold">Fund Cluster:</span> {fundCluster}
							</p>
							<p>
								<span className="font-semibold">Item Code:</span> {createForm.itemCode || "-"}
							</p>
							<p>
								<span className="font-semibold">Item Name:</span> {createForm.itemName || "-"}
							</p>
							<p>
								<span className="font-semibold">Warehouse:</span> {createForm.warehouse}
							</p>
							<p>
								<span className="font-semibold">Variance:</span>{" "}
								{(Number(createForm.physicalQty) || 0) - (Number(createForm.cardQty) || 0)}
							</p>
						</div>
						<div className="mt-3 border p-3 text-xs">
							<p className="font-semibold">Explanation</p>
							<p className="text-muted-foreground">{createForm.explanation || "-"}</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
