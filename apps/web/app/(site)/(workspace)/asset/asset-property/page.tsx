"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type AssetStatus = "Active" | "Issued" | "In Transit" | "Returned" | "For Disposal"

type AssetRecord = {
	id: string
	propertyNo: string
	assetName: string
	assetClass: string
	acquiredOn: string
	acquisitionCost: number
	custodian: string
	location: string
	status: AssetStatus
	sourceDoc: string
	attachments: string[]
	updatedAt: string
	updatedBy: string
}

type LifecycleAction = "Issue" | "Transfer" | "Return" | "Disposal"

type LifecycleLog = {
	id: string
	propertyNo: string
	action: LifecycleAction
	fromCustodian: string
	toCustodian: string
	referenceDoc: string
	reason: string
	actionDate: string
	performedBy: string
}

const INITIAL_ASSETS: AssetRecord[] = []

const INITIAL_LOGS: LifecycleLog[] = []

function statusClassName(status: AssetStatus) {
	if (status === "Active")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Issued") return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "In Transit")
		return "bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"
	if (status === "Returned")
		return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
	return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
}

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

export default function Page() {
	const { value: assets, setValue: setAssets } = useGamCollectionState<AssetRecord[]>({
		moduleKey: "asset-asset-property",
		collectionKey: "assets",
		initialValue: INITIAL_ASSETS,
	})
	const { value: logs, setValue: setLogs } = useGamCollectionState<LifecycleLog[]>({
		moduleKey: "asset-asset-property",
		collectionKey: "lifecycle-logs",
		initialValue: INITIAL_LOGS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [view, setView] = useState<"Registry" | "Lifecycle">("Registry")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<AssetStatus | "All">("All")
	const [assetsPage, setAssetsPage] = useState(1)
	const [logsPage, setLogsPage] = useState(1)
	const [assetForm, setAssetForm] = useState({
		propertyNo: "",
		assetName: "",
		assetClass: "",
		acquiredOn: "",
		acquisitionCost: "0",
		custodian: "",
		location: "",
		sourceDoc: "",
		attachmentsCsv: "",
	})
	const [lifecycleForm, setLifecycleForm] = useState({
		propertyNo: INITIAL_ASSETS[0]?.propertyNo ?? "",
		action: "Transfer" as LifecycleAction,
		toCustodian: "",
		referenceDoc: "",
		reason: "",
		actionDate: new Date().toISOString().slice(0, 10),
	})

	const visibleAssets = useMemo(() => {
		return assets.filter(asset => {
			const matchesStatus = statusFilter === "All" || asset.status === statusFilter
			const text =
				`${asset.propertyNo} ${asset.assetName} ${asset.assetClass} ${asset.custodian}`.toLowerCase()
			const matchesSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchesStatus && matchesSearch
		})
	}, [assets, search, statusFilter])
	const [pageSize, setPageSize] = useState(10)
	const assetsTotalPages = Math.max(1, Math.ceil(visibleAssets.length / pageSize))
	const paginatedAssets = useMemo(() => {
		const start = (assetsPage - 1) * pageSize
		return visibleAssets.slice(start, start + pageSize)
	}, [visibleAssets, assetsPage])
	const logsTotalPages = Math.max(1, Math.ceil(logs.length / pageSize))
	const paginatedLogs = useMemo(() => {
		const start = (logsPage - 1) * pageSize
		return logs.slice(start, start + pageSize)
	}, [logs, logsPage])
	useEffect(() => {
		if (assetsPage > assetsTotalPages) setAssetsPage(assetsTotalPages)
	}, [assetsPage, assetsTotalPages])
	useEffect(() => {
		if (logsPage > logsTotalPages) setLogsPage(logsTotalPages)
	}, [logsPage, logsTotalPages])

	function addAsset() {
		setError(null)
		if (
			assetForm.propertyNo.trim().length === 0 ||
			assetForm.assetName.trim().length === 0 ||
			assetForm.assetClass.trim().length === 0 ||
			assetForm.acquiredOn.trim().length === 0 ||
			assetForm.custodian.trim().length === 0 ||
			assetForm.location.trim().length === 0 ||
			assetForm.sourceDoc.trim().length === 0
		) {
			setError("Complete all required asset registration fields.")
			return false
		}

		const acquisitionCost = Number(assetForm.acquisitionCost)
		if (!Number.isFinite(acquisitionCost) || acquisitionCost <= 0) {
			setError("Acquisition cost must be greater than zero.")
			return false
		}

		const attachments = assetForm.attachmentsCsv
			.split(",")
			.map(item => item.trim())
			.filter(Boolean)

		setAssets(prev => [
			{
				id: String(prev.length + 1),
				propertyNo: assetForm.propertyNo.trim(),
				assetName: assetForm.assetName.trim(),
				assetClass: assetForm.assetClass.trim(),
				acquiredOn: assetForm.acquiredOn,
				acquisitionCost,
				custodian: assetForm.custodian.trim(),
				location: assetForm.location.trim(),
				status: "Active",
				sourceDoc: assetForm.sourceDoc.trim(),
				attachments,
				updatedAt: new Date().toISOString(),
				updatedBy: "property.custodian",
			},
			...prev,
		])

		setAssetForm({
			propertyNo: "",
			assetName: "",
			assetClass: "",
			acquiredOn: "",
			acquisitionCost: "0",
			custodian: "",
			location: "",
			sourceDoc: "",
			attachmentsCsv: "",
		})

		return true
	}

	function applyLifecycleAction() {
		setError(null)
		if (
			lifecycleForm.propertyNo.trim().length === 0 ||
			lifecycleForm.toCustodian.trim().length === 0 ||
			lifecycleForm.referenceDoc.trim().length === 0 ||
			lifecycleForm.reason.trim().length < 5
		) {
			setError("Lifecycle action requires property, destination custodian, reference, and reason.")
			return
		}

		const target = assets.find(asset => asset.propertyNo === lifecycleForm.propertyNo)
		if (!target) {
			setError("Selected property was not found.")
			return
		}

		const nextStatus: AssetStatus =
			lifecycleForm.action === "Disposal"
				? "For Disposal"
				: lifecycleForm.action === "Return"
					? "Returned"
					: lifecycleForm.action === "Transfer"
						? "In Transit"
						: "Issued"

		setAssets(prev =>
			prev.map(asset => {
				if (asset.propertyNo !== lifecycleForm.propertyNo) return asset
				return {
					...asset,
					custodian: lifecycleForm.toCustodian.trim(),
					status: nextStatus,
					updatedAt: new Date().toISOString(),
					updatedBy: "property.custodian",
				}
			})
		)

		setLogs(prev => [
			{
				id: `LIF-${String(prev.length + 1).padStart(4, "0")}`,
				propertyNo: lifecycleForm.propertyNo,
				action: lifecycleForm.action,
				fromCustodian: target.custodian,
				toCustodian: lifecycleForm.toCustodian.trim(),
				referenceDoc: lifecycleForm.referenceDoc.trim(),
				reason: lifecycleForm.reason.trim(),
				actionDate: lifecycleForm.actionDate,
				performedBy: "property.custodian",
			},
			...prev,
		])

		setLifecycleForm(prev => ({
			...prev,
			toCustodian: "",
			referenceDoc: "",
			reason: "",
		}))
	}

	return (
		<PsmsModulePage
			title="Asset & Property Management"
			description="Asset registry and lifecycle control panel for accountability, movement traceability, and GAM-oriented source linkages."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Asset Record"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Asset Property User Stories"
					story="As a Property Officer, I want searchable asset/property records and lifecycle logs so accountability, movement, and audit traceability remain compliant."
					regulatoryBasis="GAM property record controls supporting PAR, PTR, and registry outputs."
					acceptanceChecks={[
						"Search and status filter are displayed above the asset table.",
						"Asset records are listed in table format with traceability fields.",
						"Create asset record action is in the header and opens modal with preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<div className="flex flex-wrap gap-2">
						<button
							onClick={() => setView("Registry")}
							className={`rounded-md px-3 py-2 text-sm ${view === "Registry" ? "bg-primary text-white" : "border"}`}
						>
							Registry
						</button>
						<button
							onClick={() => setView("Lifecycle")}
							className={`rounded-md px-3 py-2 text-sm ${view === "Lifecycle" ? "bg-primary text-white" : "border"}`}
						>
							Lifecycle Log
						</button>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Log Lifecycle Event</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select
							value={lifecycleForm.propertyNo}
							onChange={event =>
								setLifecycleForm(prev => ({ ...prev, propertyNo: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							{assets.map(asset => (
								<option key={asset.propertyNo} value={asset.propertyNo}>
									{asset.propertyNo} - {asset.assetName}
								</option>
							))}
						</select>
						<select
							value={lifecycleForm.action}
							onChange={event =>
								setLifecycleForm(prev => ({
									...prev,
									action: event.target.value as LifecycleAction,
								}))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Issue">Issue</option>
							<option value="Transfer">Transfer</option>
							<option value="Return">Return</option>
							<option value="Disposal">Disposal</option>
						</select>
						<input
							value={lifecycleForm.toCustodian}
							onChange={event =>
								setLifecycleForm(prev => ({ ...prev, toCustodian: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="To custodian"
						/>
						<input
							type="date"
							value={lifecycleForm.actionDate}
							onChange={event =>
								setLifecycleForm(prev => ({ ...prev, actionDate: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={lifecycleForm.referenceDoc}
							onChange={event =>
								setLifecycleForm(prev => ({ ...prev, referenceDoc: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Reference doc (PAR/PTR/etc.)"
						/>
						<input
							value={lifecycleForm.reason}
							onChange={event =>
								setLifecycleForm(prev => ({ ...prev, reason: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm md:col-span-3"
							placeholder="Authorization reason"
						/>
					</div>
					<div className="mt-3">
						<button
							onClick={applyLifecycleAction}
							className="bg-primary rounded-md px-3 py-2 text-sm text-white"
						>
							Apply Lifecycle Action
						</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
				</div>

				{view === "Registry" && (
					<div className="bg-background rounded-lg border p-4">
						<div className="mb-3 space-y-2">
							<StepperTabs
								value={statusFilter}
								onValueChange={value => setStatusFilter(value as AssetStatus | "All")}
								items={[
									{ value: "All", label: "All", count: assets.length },
									{
										value: "Active",
										label: "Active",
										count: assets.filter(asset => asset.status === "Active").length,
									},
									{
										value: "Issued",
										label: "Issued",
										count: assets.filter(asset => asset.status === "Issued").length,
									},
									{
										value: "In Transit",
										label: "In Transit",
										count: assets.filter(asset => asset.status === "In Transit").length,
									},
									{
										value: "Returned",
										label: "Returned",
										count: assets.filter(asset => asset.status === "Returned").length,
									},
									{
										value: "For Disposal",
										label: "For Disposal",
										count: assets.filter(asset => asset.status === "For Disposal").length,
									},
								]}
							/>
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								className="min-w-72 rounded-md border px-3 py-2 text-sm"
								placeholder="Search property no, asset, class, custodian"
							/>
						</div>
						<div className="min-w-0">
							<RecordTableViewport>
								<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Asset</th>
											<th className="px-3 py-2 text-left">Class</th>
											<th className="px-3 py-2 text-left">Custodian/Location</th>
											<th className="px-3 py-2 text-right">Cost</th>
											<th className="px-3 py-2 text-left">Status</th>
											<th className="px-3 py-2 text-left">Traceability</th>
										</tr>
									</thead>
									<tbody>
										{paginatedAssets.map(asset => (
											<tr key={asset.id} className="border-b align-top">
												<td className="px-3 py-2">
													<p>{asset.assetName}</p>
													<p className="text-muted-foreground text-xs">{asset.propertyNo}</p>
													<p className="text-muted-foreground text-xs">
														Acquired: {asset.acquiredOn}
													</p>
												</td>
												<td className="px-3 py-2">{asset.assetClass}</td>
												<td className="px-3 py-2">
													<p>{asset.custodian}</p>
													<p className="text-muted-foreground text-xs">{asset.location}</p>
												</td>
												<td className="px-3 py-2 text-right">
													{formatCurrency(asset.acquisitionCost)}
												</td>
												<td className="px-3 py-2">
													<span
														className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(asset.status)}`}
													>
														{asset.status}
													</span>
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													<p>Source: {asset.sourceDoc}</p>
													<p>Attachments: {asset.attachments.length}</p>
													<p>{formatDateTime(asset.updatedAt)}</p>
													<p>{asset.updatedBy}</p>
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
									setLogsPage(1)
								}}
								className="px-3 pb-3"
							/>
						</div>
					</div>
				)}

				{view === "Lifecycle" && (
					<div className="bg-background rounded-lg border p-4">
						<div className="min-w-0">
							<RecordTableViewport>
								<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Log ID</th>
											<th className="px-3 py-2 text-left">Property / Action</th>
											<th className="px-3 py-2 text-left">Custody Flow</th>
											<th className="px-3 py-2 text-left">Reference</th>
											<th className="px-3 py-2 text-left">Audit</th>
										</tr>
									</thead>
									<tbody>
										{paginatedLogs.map(log => (
											<tr key={log.id} className="border-b align-top">
												<td className="px-3 py-2 font-medium">{log.id}</td>
												<td className="px-3 py-2">
													<p>{log.propertyNo}</p>
													<p className="text-muted-foreground text-xs">{log.action}</p>
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													<p>From: {log.fromCustodian}</p>
													<p>To: {log.toCustodian}</p>
													<p>Reason: {log.reason}</p>
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													{log.referenceDoc}
												</td>
												<td className="text-muted-foreground px-3 py-2 text-xs">
													<p>Date: {log.actionDate}</p>
													<p>User: {log.performedBy}</p>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</RecordTableViewport>
							<ModulePagination
								page={logsPage}
								totalPages={logsTotalPages}
								onPageChange={setLogsPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setAssetsPage(1)
									setLogsPage(1)
								}}
								className="px-3 pb-3"
							/>
						</div>
					</div>
				)}
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Asset Record"
				description="Left side is asset form, right side is property record preview."
				createLabel="Add Asset"
				error={error}
				onCreate={() => {
					if (addAsset()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={assetForm.propertyNo}
							onChange={event =>
								setAssetForm(prev => ({ ...prev, propertyNo: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Property number"
						/>
						<input
							value={assetForm.assetName}
							onChange={event => setAssetForm(prev => ({ ...prev, assetName: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Asset name"
						/>
						<input
							value={assetForm.assetClass}
							onChange={event =>
								setAssetForm(prev => ({ ...prev, assetClass: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Asset class"
						/>
						<input
							type="date"
							value={assetForm.acquiredOn}
							onChange={event =>
								setAssetForm(prev => ({ ...prev, acquiredOn: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="number"
							min={0}
							step="0.01"
							value={assetForm.acquisitionCost}
							onChange={event =>
								setAssetForm(prev => ({ ...prev, acquisitionCost: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Acquisition cost"
						/>
						<input
							value={assetForm.custodian}
							onChange={event => setAssetForm(prev => ({ ...prev, custodian: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Custodian"
						/>
						<input
							value={assetForm.location}
							onChange={event => setAssetForm(prev => ({ ...prev, location: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Location"
						/>
						<input
							value={assetForm.sourceDoc}
							onChange={event => setAssetForm(prev => ({ ...prev, sourceDoc: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Source document"
						/>
						<input
							value={assetForm.attachmentsCsv}
							onChange={event =>
								setAssetForm(prev => ({ ...prev, attachmentsCsv: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Attachment refs (comma-separated)"
						/>
					</div>
				}
				preview={
					<div className="bg-background rounded-md border p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">PROPERTY RECORD</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Property No:</span> {assetForm.propertyNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Acquired On:</span> {assetForm.acquiredOn || "-"}
							</p>
							<p>
								<span className="font-semibold">Asset:</span> {assetForm.assetName || "-"}
							</p>
							<p>
								<span className="font-semibold">Class:</span> {assetForm.assetClass || "-"}
							</p>
							<p>
								<span className="font-semibold">Custodian:</span> {assetForm.custodian || "-"}
							</p>
							<p>
								<span className="font-semibold">Location:</span> {assetForm.location || "-"}
							</p>
							<p>
								<span className="font-semibold">Acquisition Cost:</span>{" "}
								{Number.isFinite(Number(assetForm.acquisitionCost))
									? formatCurrency(Number(assetForm.acquisitionCost))
									: formatCurrency(0)}
							</p>
							<p>
								<span className="font-semibold">Source Doc:</span> {assetForm.sourceDoc || "-"}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
