"use client"

import { useEffect, useMemo, useState } from "react"
import { Alert02Icon, Invoice01Icon, ViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type RpcppeRow = {
	id: string
	propertyNo: string
	assetName: string
	propertyType: string
	custodian: string
	recordQty: number
	physicalQty: number
	condition: "Good" | "Needs Repair" | "Unserviceable"
	varianceExplanation: string
}

type FinalizedRecord = {
	year: string
	fundCluster: string
	committeeLead: string
	approvedBy: string
	finalizedAt: string
}

const INITIAL_ROWS: RpcppeRow[] = [
	{
		id: "1",
		propertyNo: "PPE-OE-2024-001",
		assetName: "Air Conditioner - Split Type",
		propertyType: "Office Equipment",
		custodian: "Ricardo B. Santos",
		recordQty: 1,
		physicalQty: 1,
		condition: "Good",
		varianceExplanation: "",
	},
	{
		id: "2",
		propertyNo: "PPE-IT-2024-017",
		assetName: "Laptop Computer",
		propertyType: "ICT Equipment",
		custodian: "Jennifer A. Fernandez",
		recordQty: 2,
		physicalQty: 1,
		condition: "Needs Repair",
		varianceExplanation: "One unit under RLSDDP evaluation",
	},
	{
		id: "3",
		propertyNo: "PPE-ME-2024-002",
		assetName: "Generator Set",
		propertyType: "Machinery",
		custodian: "Ramon P. Garcia",
		recordQty: 1,
		physicalQty: 1,
		condition: "Good",
		varianceExplanation: "",
	},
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
	const { value: rows, setValue: setRows } = useGamCollectionState<RpcppeRow[]>({
		moduleKey: "reports-rpcppe",
		collectionKey: "rows",
		initialValue: INITIAL_ROWS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [year, setYear] = useState("2026")
	const [fundCluster, setFundCluster] = useState("Regular Agency Fund")
	const [page, setPage] = useState(1)
	const [committeeLead, setCommitteeLead] = useState("")
	const [approvedBy, setApprovedBy] = useState("")
	const [committeeCertified, setCommitteeCertified] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const { value: finalized, setValue: setFinalized } = useGamCollectionState<FinalizedRecord[]>({
		moduleKey: "reports-rpcppe",
		collectionKey: "finalized",
		initialValue: [],
	})
	const { value: exportTrail, setValue: setExportTrail } = useGamCollectionState<string[]>({
		moduleKey: "reports-rpcppe",
		collectionKey: "export-trail",
		initialValue: [],
	})
	const [createForm, setCreateForm] = useState({
		propertyNo: "",
		assetName: "",
		propertyType: "",
		custodian: "",
		recordQty: "0",
		physicalQty: "0",
		condition: "Good" as RpcppeRow["condition"],
		varianceExplanation: "",
	})

	const lockKey = `${year}-${fundCluster}`
	const locked = finalized.some(item => `${item.year}-${item.fundCluster}` === lockKey)

	const summary = useMemo(() => {
		const recordQty = rows.reduce((sum, row) => sum + row.recordQty, 0)
		const physicalQty = rows.reduce((sum, row) => sum + row.physicalQty, 0)
		const discrepancies = rows.filter(row => row.recordQty !== row.physicalQty).length
		return {
			recordQty,
			physicalQty,
			discrepancies,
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
		if (locked) return
		const qty = Number(value)
		if (!Number.isFinite(qty) || qty < 0) return
		setRows(prev => prev.map(row => (row.id === id ? { ...row, physicalQty: qty } : row)))
	}

	function updateCondition(id: string, condition: RpcppeRow["condition"]) {
		if (locked) return
		setRows(prev => prev.map(row => (row.id === id ? { ...row, condition } : row)))
	}

	function updateExplanation(id: string, varianceExplanation: string) {
		if (locked) return
		setRows(prev => prev.map(row => (row.id === id ? { ...row, varianceExplanation } : row)))
	}

	function addCountLine() {
		setError(null)
		if (locked) {
			setError("Selected reporting set is finalized. Reopen before adding lines.")
			return false
		}
		if (
			createForm.propertyNo.trim().length === 0 ||
			createForm.assetName.trim().length === 0 ||
			createForm.propertyType.trim().length === 0 ||
			createForm.custodian.trim().length === 0
		) {
			setError("Complete all required property line details.")
			return false
		}

		const recordQty = Number(createForm.recordQty)
		const physicalQty = Number(createForm.physicalQty)
		if (!Number.isFinite(recordQty) || recordQty < 0 || !Number.isFinite(physicalQty) || physicalQty < 0) {
			setError("Record and physical quantities must be valid non-negative numbers.")
			return false
		}

		setRows(prev => [
			{
				id: String(prev.length + 1),
				propertyNo: createForm.propertyNo.trim(),
				assetName: createForm.assetName.trim(),
				propertyType: createForm.propertyType.trim(),
				custodian: createForm.custodian.trim(),
				recordQty,
				physicalQty,
				condition: createForm.condition,
				varianceExplanation: createForm.varianceExplanation.trim(),
			},
			...prev,
		])

		setCreateForm({
			propertyNo: "",
			assetName: "",
			propertyType: "",
			custodian: "",
			recordQty: "0",
			physicalQty: "0",
			condition: "Good",
			varianceExplanation: "",
		})
		return true
	}

	function finalize() {
		setError(null)
		if (locked) {
			setError("Selected reporting set is already finalized.")
			return
		}

		if (!committeeCertified) {
			setError("Committee certification is required before finalization.")
			return
		}
		if (committeeLead.trim().length === 0 || approvedBy.trim().length === 0) {
			setError("Committee lead and approver are required.")
			return
		}

		const unresolved = rows.some(
			row => row.recordQty !== row.physicalQty && row.varianceExplanation.trim().length < 5,
		)
		if (unresolved) {
			setError("Every variance row must include an explanation.")
			return
		}

		setFinalized(prev => [
			{
				year,
				fundCluster,
				committeeLead: committeeLead.trim(),
				approvedBy: approvedBy.trim(),
				finalizedAt: new Date().toISOString(),
			},
			...prev,
		])
	}

	function reopen() {
		setFinalized(prev => prev.filter(item => `${item.year}-${item.fundCluster}` !== lockKey))
	}

	function exportReport(format: "PDF" | "XLSX") {
		setExportTrail(prev => [`${new Date().toISOString()} | ${format} | year=${year} | fund=${fundCluster}`, ...prev])
	}

	return (
		<PsmsModulePage
			title="RPCPPE"
			description="Report on the Physical Count of Property, Plant and Equipment with certification workflow, discrepancy handling, and period locking."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create RPCPPE Line"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="RPCPPE User Stories"
					story="As an Inventory Committee member, I want RPCPPE count records so PPE balances, conditions, and variances are validated before report finalization."
					regulatoryBasis="GAM Volume II prescribed Report on the Physical Count of Property, Plant and Equipment (RPCPPE)."
					acceptanceChecks={[
						"Search/filter fields and report context are shown before the table.",
						"Physical count table captures condition and variance explanation.",
						"Create count line uses modal form with right-side preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-3 md:grid-cols-5">
						<select value={year} onChange={event => setYear(event.target.value)} className="rounded-md border px-3 py-2 text-sm">
							<option value="2026">2026</option>
							<option value="2025">2025</option>
							<option value="2024">2024</option>
						</select>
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
							value={committeeLead}
							onChange={event => setCommitteeLead(event.target.value)}
							placeholder="Committee lead"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={approvedBy}
							onChange={event => setApprovedBy(event.target.value)}
							placeholder="Approving official"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
							<input
								type="checkbox"
								checked={committeeCertified}
								onChange={event => setCommitteeCertified(event.target.checked)}
								disabled={locked}
							/>
							Committee Certified
						</label>
					</div>

					<div className="psms-stats-grid mt-3 grid gap-3 md:grid-cols-3">
						<ModuleMetricCard
							label="Record Qty Total"
							value={summary.recordQty}
							icon={<HugeiconsIcon icon={Invoice01Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Physical Qty Total"
							value={summary.physicalQty}
							icon={<HugeiconsIcon icon={ViewIcon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Items with Variance"
							value={summary.discrepancies}
							icon={<HugeiconsIcon icon={Alert02Icon} className="size-5" />}
						/>
					</div>

					<div className="mt-3 flex flex-wrap gap-2">
						<button onClick={finalize} className="rounded-md bg-primary px-3 py-2 text-sm text-white">
							Finalize Report
						</button>
						<button onClick={reopen} className="rounded-md border px-3 py-2 text-sm">
							Reopen
						</button>
						<button onClick={() => exportReport("PDF")} className="rounded-md border px-3 py-2 text-sm">
							Export PDF
						</button>
						<button onClick={() => exportReport("XLSX")} className="rounded-md border px-3 py-2 text-sm">
							Export XLSX
						</button>
					</div>
					{locked && <p className="mt-2 text-xs text-emerald-700">Selected report set is finalized and locked.</p>}
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Property</th>
									<th className="px-3 py-2 text-left">Type</th>
									<th className="px-3 py-2 text-left">Custodian</th>
									<th className="px-3 py-2 text-right">Record Qty</th>
									<th className="px-3 py-2 text-right">Physical Qty</th>
									<th className="px-3 py-2 text-left">Condition</th>
									<th className="px-3 py-2 text-left">Variance Explanation</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.map(row => (
									<tr key={row.id} className="border-b align-top">
										<td className="px-3 py-2">
											<p>{row.assetName}</p>
											<p className="text-xs text-muted-foreground">{row.propertyNo}</p>
										</td>
										<td className="px-3 py-2">{row.propertyType}</td>
										<td className="px-3 py-2">{row.custodian}</td>
										<td className="px-3 py-2 text-right">{row.recordQty}</td>
										<td className="px-3 py-2 text-right">
											<input
												type="number"
												min={0}
												value={row.physicalQty}
												disabled={locked}
												onChange={event => updatePhysical(row.id, event.target.value)}
												className="w-20 rounded-md border px-2 py-1 text-right"
											/>
										</td>
										<td className="px-3 py-2">
											<select
												value={row.condition}
												disabled={locked}
												onChange={event => updateCondition(row.id, event.target.value as RpcppeRow["condition"])}
												className="rounded-md border px-2 py-1"
											>
												<option value="Good">Good</option>
												<option value="Needs Repair">Needs Repair</option>
												<option value="Unserviceable">Unserviceable</option>
											</select>
										</td>
										<td className="px-3 py-2">
											<input
												value={row.varianceExplanation}
												disabled={locked}
												onChange={event => updateExplanation(row.id, event.target.value)}
												placeholder={row.recordQty === row.physicalQty ? "No variance" : "Required for variance"}
												className="w-full min-w-52 rounded-md border px-2 py-1"
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} />
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<h2 className="text-sm font-semibold">Finalization History</h2>
						<div className="mt-2 space-y-2 text-xs">
							{finalized.length === 0 && <p className="text-muted-foreground">No finalization history yet.</p>}
							{finalized.map(item => (
								<div key={`${item.year}-${item.fundCluster}`} className="rounded-md border p-2">
									<p className="font-medium">
										{item.year} • {item.fundCluster}
									</p>
									<p className="text-muted-foreground">Committee lead: {item.committeeLead}</p>
									<p className="text-muted-foreground">Approved by: {item.approvedBy}</p>
									<p className="text-muted-foreground">{formatDateTime(item.finalizedAt)}</p>
								</div>
							))}
						</div>
					</div>
					<div className="rounded-lg border bg-white p-4">
						<h2 className="text-sm font-semibold">Export Trail</h2>
						<div className="mt-2 space-y-2 text-xs">
							{exportTrail.length === 0 && <p className="text-muted-foreground">No exports yet.</p>}
							{exportTrail.map(item => (
								<div key={item} className="rounded-md border p-2 text-muted-foreground">
									{item}
								</div>
							))}
						</div>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add RPCPPE Count Line"
				description="Left side is property count form, right side is RPCPPE preview."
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
							value={createForm.propertyType}
							onChange={event => setCreateForm(prev => ({ ...prev, propertyType: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property type"
						/>
						<input
							value={createForm.custodian}
							onChange={event => setCreateForm(prev => ({ ...prev, custodian: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Custodian"
						/>
						<input
							type="number"
							min={0}
							value={createForm.recordQty}
							onChange={event => setCreateForm(prev => ({ ...prev, recordQty: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Record quantity"
						/>
						<input
							type="number"
							min={0}
							value={createForm.physicalQty}
							onChange={event => setCreateForm(prev => ({ ...prev, physicalQty: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Physical quantity"
						/>
						<select
							value={createForm.condition}
							onChange={event => setCreateForm(prev => ({ ...prev, condition: event.target.value as RpcppeRow["condition"] }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Good">Good</option>
							<option value="Needs Repair">Needs Repair</option>
							<option value="Unserviceable">Unserviceable</option>
						</select>
						<input
							value={createForm.varianceExplanation}
							onChange={event => setCreateForm(prev => ({ ...prev, varianceExplanation: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Variance explanation"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">RPCPPE SHEET PREVIEW</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Year:</span> {year}
							</p>
							<p>
								<span className="font-semibold">Fund Cluster:</span> {fundCluster}
							</p>
							<p>
								<span className="font-semibold">Property No:</span> {createForm.propertyNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Asset:</span> {createForm.assetName || "-"}
							</p>
							<p>
								<span className="font-semibold">Type:</span> {createForm.propertyType || "-"}
							</p>
							<p>
								<span className="font-semibold">Custodian:</span> {createForm.custodian || "-"}
							</p>
							<p>
								<span className="font-semibold">Condition:</span> {createForm.condition}
							</p>
							<p>
								<span className="font-semibold">Variance:</span>{" "}
								{(Number(createForm.physicalQty) || 0) - (Number(createForm.recordQty) || 0)}
							</p>
						</div>
						<div className="mt-3 border p-3 text-xs">
							<p className="font-semibold">Variance Explanation</p>
							<p className="text-muted-foreground">{createForm.varianceExplanation || "-"}</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
