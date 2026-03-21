"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import type { GamRow } from "@/features/gam/components/gam-report-workbench"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { authClient } from "@/services/better-auth/auth-client"

type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type IssuedItemLog = {
	id: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	issuedBy: string
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	barcode: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	batchAllocations: BatchAllocation[]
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

function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

function normalizeCategory(category: string) {
	return category.trim().toLowerCase()
}

function isSuppliesCategory(category: string) {
	return normalizeCategory(category).includes("supply")
}

function isSemiExpendableCategory(category: string) {
	return normalizeCategory(category).includes("semi")
}

function isPpeCategory(category: string) {
	return normalizeCategory(category).includes("ppe")
}

function daysUntil(expiryDate: string) {
	const now = new Date()
	const end = new Date(expiryDate)
	const ms = end.getTime() - now.getTime()
	return Math.floor(ms / (1000 * 60 * 60 * 24))
}

function computeBatchStatus(expiryDate: string): BatchStatus {
	const days = daysUntil(expiryDate)
	if (days < 0) return "Expired"
	if (days <= 30) return "Near Expiry"
	return "Healthy"
}

function generateId(prefix: string) {
	return `${prefix}-${new Date().toISOString().replace(/\D/g, "").slice(-10)}`
}

type IssuedItemAction = {
	label: string
	onClick: (target: IssuedItemLog) => void
}

export default function Page() {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const userRole = extractRole(session?.user)

	const { value: rows, isHydrating } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: icsRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-ics",
		collectionKey: "rows",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [viewRow, setViewRow] = useState<IssuedItemLog | null>(null)

	const enduserRows = useMemo(
		() => rows.filter(row => (row.requestedByRole ? row.requestedByRole === "enduser" : true)),
		[rows]
	)

	const filteredRows = useMemo(() => {
		return enduserRows.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const haystack =
				`${row.risNo} ${row.stockNo} ${row.description} ${row.requestedByName} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [enduserRows, search, statusFilter])
	const statusCounts = useMemo(
		() => ({
			all: enduserRows.length,
			issued: enduserRows.filter(row => row.status === "Issued").length,
			returned: enduserRows.filter(row => row.status === "Returned").length,
		}),
		[enduserRows]
	)

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, safePage, pageSize])

	function setWorkbenchFormPrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`f_${fieldId}`, value)
	}

	function setWorkbenchTablePrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`t0_${fieldId}`, value)
	}

	function openRequestedReportForm(
		row: IssuedItemLog,
		target:
			| "request"
			| "rrsp"
			| "itr"
			| "rlsddsp"
			| "rpcsp"
			| "iirusp"
			| "ptr"
			| "rlsddp"
			| "rpcppe"
			| "iirup"
			| "rpci"
			| "wmr" = "request"
	) {
		const request = row.endUserActionStatus
		const resolvedTarget =
			target !== "request"
				? target
				: request === "Return Requested"
					? isSemiExpendableCategory(row.category)
						? "rrsp"
						: isPpeCategory(row.category)
							? "ptr"
							: "rpci"
					: request === "Disposal Requested"
						? "wmr"
						: request === "Loss Reported"
							? isSemiExpendableCategory(row.category)
								? "rlsddsp"
								: isPpeCategory(row.category)
									? "rlsddp"
									: "rpci"
							: request === "Damage Reported"
								? isSemiExpendableCategory(row.category)
									? "rlsddsp"
									: isPpeCategory(row.category)
										? "rlsddp"
										: isSuppliesCategory(row.category)
											? "wmr"
											: "rpci"
								: null

		if (!resolvedTarget) {
			toast.info("No report action selected.")
			return
		}

		const reportDate = new Date().toISOString().slice(0, 10)
		const actionType =
			request === "Return Requested"
				? "return"
				: request === "Disposal Requested"
					? "disposal"
					: request === "Loss Reported"
						? "lost"
						: request === "Damage Reported"
							? "damaged"
							: "manual"
		const params = new URLSearchParams({
			openCreate: "1",
			launchId: generateId("launch"),
			source: "supply-issued-items",
			actionType,
			reportDate,
			risNo: row.risNo,
			stockNo: row.stockNo,
			description: row.description,
			category: row.category,
			unit: row.unit,
			quantity: String(row.issuedQty),
			entityName: row.officeName,
			fundCluster: row.fundCluster,
			departmentOffice: row.division,
			requestedByName: row.requestedByName,
			issuedBy: row.issuedBy,
			issuedDate: row.issuedAt.slice(0, 10),
			barcode: row.barcode,
			icsNo: findIcsNoForRow(row),
		})

		const hasExpiry = row.batchAllocations.find(batch => Boolean(batch.expiryDate))?.expiryDate
		if (hasExpiry) params.set("expiryDate", hasExpiry.slice(0, 10))

		const issuedQty = Number.isFinite(row.issuedQty) ? row.issuedQty : Number(row.issuedQty ?? 0)
		const prepareInventoryCountParams = (loss = false) => {
			params.set("lineArticle", row.category)
			params.set("lineDescription", row.description)
			params.set("lineStockNo", row.stockNo)
			params.set("lineUnitOfMeasure", row.unit)
			params.set("lineBalancePerCard", String(Math.max(issuedQty, 0)))
			params.set("lineUnitValue", "0")
			params.set("lineOnHandPerCount", loss ? "0" : String(Math.max(issuedQty, 0)))
			params.set("lineShortageOverage", loss ? String(-Math.max(issuedQty, 0)) : "0")
		}

		if (resolvedTarget === "rrsp") {
			router.push(`/reports/rrsp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "itr") {
			params.set("transferType", "Reassignment")
			router.push(`/reports/itr?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rlsddsp") {
			params.set("statusOfProperty", actionType === "damaged" ? "Damaged" : "Lost")
			router.push(`/reports/rlsddsp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rpcsp") {
			prepareInventoryCountParams(actionType === "lost")
			params.set("lineRemarks", "RPCSP initiated by Supply.")
			router.push(`/reports/rpcsp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "iirusp") {
			router.push(`/reports/iirusp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "ptr") {
			setWorkbenchFormPrefill(params, "entityName", row.officeName)
			setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
			setWorkbenchFormPrefill(
				params,
				"fromAccountableOfficerAgencyFundCluster",
				row.requestedByName
			)
			setWorkbenchFormPrefill(
				params,
				"toAccountableOfficerAgencyFundCluster",
				row.issuedBy || "Supply Officer"
			)
			setWorkbenchFormPrefill(params, "ptrDate", reportDate)
			setWorkbenchFormPrefill(params, "transferType", "Reassignment")
			setWorkbenchFormPrefill(params, "reasonForTransfer", "Transfer processed by Supply.")
			setWorkbenchTablePrefill(params, "dateAcquired", row.issuedAt.slice(0, 10) || reportDate)
			setWorkbenchTablePrefill(params, "propertyNo", row.stockNo)
			setWorkbenchTablePrefill(params, "description", row.description)
			setWorkbenchTablePrefill(params, "amount", "0")
			setWorkbenchTablePrefill(params, "conditionOfPpe", "Serviceable")
			router.push(`/reports/ptr?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rlsddp") {
			setWorkbenchFormPrefill(params, "entityName", row.officeName)
			setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
			setWorkbenchFormPrefill(params, "departmentOffice", row.division)
			setWorkbenchFormPrefill(params, "accountableOfficer", row.requestedByName)
			setWorkbenchFormPrefill(params, "designation", "End User")
			setWorkbenchFormPrefill(params, "policeNotified", "No")
			setWorkbenchFormPrefill(params, "policeNotifiedDate", reportDate)
			setWorkbenchFormPrefill(params, "parNo", row.risNo)
			setWorkbenchFormPrefill(params, "parDate", row.issuedAt.slice(0, 10) || reportDate)
			setWorkbenchFormPrefill(params, "statusOfProperty", actionType === "damaged" ? "Damaged" : "Lost")
			setWorkbenchFormPrefill(params, "propertyNo", row.stockNo)
			setWorkbenchFormPrefill(params, "description", row.description)
			setWorkbenchFormPrefill(params, "acquisitionCost", "0")
			setWorkbenchFormPrefill(params, "circumstance", "Incident filed from supply issued-item flow.")
			setWorkbenchFormPrefill(params, "accountableOfficerSignature", row.requestedByName)
			setWorkbenchFormPrefill(
				params,
				"immediateSupervisorSignature",
				row.issuedBy || "Supply Officer"
			)
			setWorkbenchFormPrefill(params, "immediateSupervisorDate", reportDate)
			setWorkbenchFormPrefill(params, "dateIssued", reportDate)
			router.push(`/reports/rlsddp?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rpcppe") {
			prepareInventoryCountParams(actionType === "lost")
			params.set("lineRemarks", "RPCPPE initiated by Supply.")
			router.push(`/reports/rpcppe?${params.toString()}`)
			return
		}
		if (resolvedTarget === "iirup") {
			setWorkbenchFormPrefill(params, "asAt", reportDate)
			setWorkbenchFormPrefill(params, "entityName", row.officeName)
			setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
			setWorkbenchFormPrefill(params, "nameOfAccountableOfficer", row.requestedByName)
			setWorkbenchFormPrefill(params, "designation", "End User")
			setWorkbenchFormPrefill(params, "station", row.division)
			setWorkbenchFormPrefill(params, "inventory", row.category)
			setWorkbenchFormPrefill(params, "dateAcquired", row.issuedAt.slice(0, 10))
			setWorkbenchFormPrefill(params, "particularsArticles", row.description)
			setWorkbenchFormPrefill(params, "propertyNo", row.stockNo)
			setWorkbenchFormPrefill(params, "qty", String(Math.max(issuedQty, 0)))
			setWorkbenchFormPrefill(params, "unitCost", "0")
			setWorkbenchFormPrefill(params, "totalCost", "0")
			setWorkbenchFormPrefill(params, "accumulatedDepreciation", "0")
			setWorkbenchFormPrefill(params, "carryingAmount", "0")
			setWorkbenchFormPrefill(params, "remarks", "Generated from supply issued-item flow.")
			setWorkbenchFormPrefill(params, "disposal", "0")
			setWorkbenchFormPrefill(params, "sale", "0")
			setWorkbenchFormPrefill(params, "transfer", actionType === "return" ? "1" : "0")
			setWorkbenchFormPrefill(params, "destruction", actionType === "damaged" ? "1" : "0")
			setWorkbenchFormPrefill(params, "othersSpecify", actionType === "lost" ? "Lost item" : "")
			setWorkbenchFormPrefill(params, "total", "0")
			setWorkbenchFormPrefill(params, "appraisedValue", "0")
			setWorkbenchFormPrefill(params, "recordOfSalesOrNo", "")
			setWorkbenchFormPrefill(params, "recordOfSalesAmount", "0")
			setWorkbenchFormPrefill(params, "accountableOfficerSignatory", row.requestedByName)
			setWorkbenchFormPrefill(params, "authorizedOfficialSignatory", row.issuedBy)
			setWorkbenchFormPrefill(params, "accountableOfficerDesignationFooter", "End User")
			setWorkbenchFormPrefill(params, "authorizedOfficialDesignation", "Supply Officer")
			setWorkbenchFormPrefill(params, "inspectionOfficerSignatory", row.issuedBy)
			setWorkbenchFormPrefill(params, "witnessSignatory", row.issuedBy)
			setWorkbenchFormPrefill(params, "witnessDispositionDay", reportDate.slice(8, 10))
			setWorkbenchFormPrefill(params, "witnessDispositionMonth", reportDate.slice(5, 7))
			router.push(`/reports/iirup?${params.toString()}`)
			return
		}
		if (resolvedTarget === "rpci") {
			prepareInventoryCountParams(actionType === "lost")
			params.set("lineRemarks", "RPCI initiated by Supply.")
			router.push(`/reports/rpci?${params.toString()}`)
			return
		}

		router.push(`/reports/wmr?${params.toString()}`)
	}

	function findIcsNoForRow(row: IssuedItemLog) {
		const byStock = icsRows.find(
			doc => (doc.values?.inventoryItemNo ?? "") === row.stockNo && (doc.values?.purchaseRequestRef ?? "") === row.risNo
		)
		if (byStock) return String(byStock.values?.icsNo ?? "")
		const byRef = icsRows.find(doc => (doc.values?.purchaseRequestRef ?? "") === row.risNo)
		return byRef ? String(byRef.values?.icsNo ?? "") : ""
	}

	function getRowActions(row: IssuedItemLog): IssuedItemAction[] {
		if (row.status === "Returned") return []
		if (userRole === "inspection") {
			return []
		}

		const actions: IssuedItemAction[] = []
		if (row.endUserActionStatus) {
			const label =
				row.endUserActionStatus === "Return Requested"
					? "Open Requested Return Form"
					: row.endUserActionStatus === "Disposal Requested"
						? "Open Requested Disposal Form"
						: row.endUserActionStatus === "Loss Reported"
							? "Open Requested Loss Form"
							: "Open Requested Damage Form"
			actions.push({
				label,
				onClick: (target: IssuedItemLog) => {
					openRequestedReportForm(target)
				},
			})
		}
		if (isSuppliesCategory(row.category)) {
			actions.push(
				{
					label: "Open RPCI Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rpci")
					},
				},
				{
					label: "Open WMR Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "wmr")
					},
				},
				{
					label: "Open Supply Return (RPCI) Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rpci")
					},
				}
			)
			return actions
		}
		if (isSemiExpendableCategory(row.category)) {
			actions.push(
				{
					label: "Open RRSP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rrsp")
					},
				},
				{
					label: "Open ITR Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "itr")
					},
				},
				{
					label: "Open RLSDDSP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rlsddsp")
					},
				},
				{
					label: "Open RPCSP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rpcsp")
					},
				},
				{
					label: "Open IIRUSP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "iirusp")
					},
				}
			)
			return actions
		}
		if (isPpeCategory(row.category)) {
			actions.push(
				{
					label: "Open PTR Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "ptr")
					},
				},
				{
					label: "Open RLSDDP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rlsddp")
					},
				},
				{
					label: "Open RPCPPE Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "rpcppe")
					},
				},
				{
					label: "Open IIRUP Form",
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target, "iirup")
					},
				}
			)
			return actions
		}

		actions.push(
			{
				label: "Open Return Form",
				onClick: (target: IssuedItemLog) => {
					openRequestedReportForm(target, "rpci")
				},
			},
			{
				label: "Open Loss Form",
				onClick: (target: IssuedItemLog) => {
					openRequestedReportForm(target, "rpci")
				},
			},
			{
				label: "Open Damage Form",
				onClick: (target: IssuedItemLog) => {
					openRequestedReportForm(target, "rpci")
				},
			}
		)
		return actions
	}

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="Issued Items Tracker"
				description="Track all issued items, requester details, barcode data, and allocated batches."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (userRole !== "supply" && userRole !== "superadmin" && userRole !== "inspection") {
		return (
			<PsmsModulePage
				title="Issued Items Tracker"
				description="Track all issued items, requester details, barcode data, and allocated batches."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only `supply` and `inspection` accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Issued Items Tracker"
			description="Track all issued items, requester details, barcode data, and allocated batches."
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search RIS, requester, stock no, description, barcode"
							className="rounded-md border px-3 py-2 text-sm md:col-span-3"
						/>
						<div className="text-xs text-muted-foreground md:text-right">
							Showing: <span className="font-medium text-foreground">{statusFilter}</span>
						</div>
					</div>
					<div className="mt-3">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as "All" | "Issued" | "Returned")}
							items={[
								{ value: "All", label: "All", count: statusCounts.all },
								{ value: "Issued", label: "Issued", count: statusCounts.issued },
								{ value: "Returned", label: "Returned", count: statusCounts.returned },
							]}
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">RIS</th>
									<th className="px-3 py-2 text-left">Requester</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Barcode</th>
									<th className="px-3 py-2 text-right">Issued Qty</th>
									<th className="px-3 py-2 text-left">Issued At</th>
									<th className="px-3 py-2 text-left">Batches</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">End User Request</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRows.length === 0 && (
									<tr>
										<td colSpan={10} className="px-3 py-8 text-center text-sm text-muted-foreground">
											No issued items found.
										</td>
									</tr>
								)}
								{paginatedRows.map(row => {
									const rowActions = getRowActions(row)
									const showGenerateRpciButton =
										row.status !== "Returned" &&
										isSuppliesCategory(row.category) &&
										(userRole === "supply" || userRole === "inspection" || userRole === "superadmin")
									return (
									<tr key={row.id} className="border-b align-top">
										<td className="px-3 py-2">
											<p className="font-medium">{row.risNo}</p>
											<p className="text-xs text-muted-foreground">{row.fundCluster}</p>
										</td>
										<td className="px-3 py-2">
											<p className="font-medium">{row.requestedByName}</p>
											<p className="text-xs text-muted-foreground">
												{row.division} · {row.officeName}
											</p>
										</td>
										<td className="px-3 py-2">
											<p className="font-medium">{row.description}</p>
											<p className="text-xs text-muted-foreground">
												{row.stockNo} · {row.category} · {row.unit}
											</p>
										</td>
										<td className="px-3 py-2">
											<CentralizedBarcode value={row.barcode} height={24} width={1} fontSize={10} />
											<p className="mt-1 text-[11px] text-muted-foreground">{row.barcode}</p>
										</td>
										<td className="px-3 py-2 text-right font-medium">{row.issuedQty}</td>
										<td className="px-3 py-2">
											<p>{formatDateTime(row.issuedAt)}</p>
											<p className="text-xs text-muted-foreground">{row.issuedBy}</p>
										</td>
										<td className="px-3 py-2 text-xs">
											{row.batchAllocations.length > 0 ? (
												row.batchAllocations.map((batch, index) => (
													<div key={`${row.id}-${index}`} className="mb-1 last:mb-0">
														<p>
															{batch.batchNo} × {batch.qty}
														</p>
														{batch.expiryDate && (
															<p
																className={`text-[11px] ${
																	computeBatchStatus(batch.expiryDate) === "Expired"
																		? "text-rose-600"
																		: computeBatchStatus(batch.expiryDate) === "Near Expiry"
																			? "text-amber-600"
																			: "text-slate-500"
																}`}
															>
																exp {batch.expiryDate}
															</p>
														)}
													</div>
												))
											) : (
												<span className="text-muted-foreground">—</span>
											)}
										</td>
										<td className="px-3 py-2">
											<Badge
												variant={row.status === "Issued" ? "default" : "secondary"}
												className="text-[11px]"
											>
												{row.status}
											</Badge>
										</td>
										<td className="px-3 py-2 text-xs text-slate-700">
											{row.endUserActionStatus ? (
												<div>
													<p className="font-medium">{row.endUserActionStatus}</p>
													{row.endUserActionAt ? (
														<p className="text-muted-foreground">{formatDateTime(row.endUserActionAt)}</p>
													) : null}
												</div>
											) : (
												<span className="text-muted-foreground">No pending request</span>
											)}
										</td>
										<td className="px-3 py-2">
											<div className="flex items-center gap-2">
												{showGenerateRpciButton ? (
													<Button
														type="button"
														size="sm"
														variant="outline"
														className="h-8"
														onClick={() => openRequestedReportForm(row, "rpci")}
													>
														Generate RPCI
													</Button>
												) : null}
												{rowActions.length > 0 ? (
													<DataTableRowActions row={row} onView={setViewRow} customActions={rowActions} />
												) : (
													<span className="text-xs text-muted-foreground">No actions</span>
												)}
											</div>
										</td>
									</tr>
								)})}
							</tbody>
						</table>
					</div>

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
				open={Boolean(viewRow)}
				onOpenChange={open => {
					if (!open) setViewRow(null)
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Issued Record Details</DialogTitle>
						<DialogDescription>
							Full details of the selected issued item record.
						</DialogDescription>
					</DialogHeader>

					{viewRow ? (
						<div className="grid gap-3 text-sm sm:grid-cols-2">
							<div>
								<p className="text-xs text-muted-foreground">RIS No.</p>
								<p className="font-medium">{viewRow.risNo}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Status</p>
								<p className="font-medium">{viewRow.status}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Requester</p>
								<p className="font-medium">{viewRow.requestedByName}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Issued By</p>
								<p className="font-medium">{viewRow.issuedBy}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Stock No.</p>
								<p className="font-medium">{viewRow.stockNo}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Item</p>
								<p className="font-medium">{viewRow.description}</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Category / Unit</p>
								<p className="font-medium">
									{viewRow.category} / {viewRow.unit}
								</p>
							</div>
							<div>
								<p className="text-xs text-muted-foreground">Issued Qty</p>
								<p className="font-medium">{viewRow.issuedQty}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-xs text-muted-foreground">Barcode</p>
								<p className="font-medium">{viewRow.barcode}</p>
							</div>
							<div className="sm:col-span-2">
								<p className="text-xs text-muted-foreground">Batches</p>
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
								<p className="text-xs text-muted-foreground">End User Request</p>
								<p className="font-medium">{viewRow.endUserActionStatus ?? "No pending request"}</p>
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
