"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Badge } from "@/core/components/ui/badge"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import type { GamRow } from "@/features/gam/components/gam-report-workbench"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useCreateItrReportMutation } from "@/features/gam/itr-reports/api/use-itr-reports"
import { useCreateRpciReportMutation } from "@/features/gam/rpci-reports/api/use-rpci-reports"
import { useCreateRlsddspReportMutation } from "@/features/gam/rlsddsp-reports/api/use-rlsddsp-reports"
import { useCreateRrspReportMutation } from "@/features/gam/rrsp-reports/use-rrsp-reports"
import { authClient } from "@/services/better-auth/auth-client"

type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

type BatchStatus = "Healthy" | "Near Expiry" | "Expired"

type ExpiryBatchRow = {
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

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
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

export default function Page() {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const userRole = extractRole(session?.user)
	const createRrspMutation = useCreateRrspReportMutation()
	const createItrMutation = useCreateItrReportMutation()
	const createRpciMutation = useCreateRpciReportMutation()
	const createRlsddspMutation = useCreateRlsddspReportMutation()

	const { value: rows, setValue: setSupplyRows, isHydrating } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setEnduserRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: icsRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-ics",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: expiryBatches, setValue: setExpiryBatches } = useGamCollectionState<ExpiryBatchRow[]>({
		moduleKey: "supply-batch-expiry-monitoring",
		collectionKey: "batches",
		initialValue: [],
	})
	const { setValue: setPtrRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-ptr",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setRlsddpRows } = useGamCollectionState<GamRow[]>({
		moduleKey: "reports-rlsddp",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [processingId, setProcessingId] = useState<string | null>(null)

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

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, safePage, pageSize])

	function pushNotification(title: string, message: string, audience: AppNotification["audience"] = "all") {
		const notification: AppNotification = {
			id: generateId("notif"),
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		setNotifications(prev => [notification, ...prev].slice(0, 200))
	}

	function setWorkbenchFormPrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`f_${fieldId}`, value)
	}

	function setWorkbenchTablePrefill(params: URLSearchParams, fieldId: string, value: string) {
		params.set(`t0_${fieldId}`, value)
	}

	function openRequestedReportForm(row: IssuedItemLog) {
		const request = row.endUserActionStatus
		if (!request) {
			toast.info("No pending end-user report request for this item.")
			return
		}

		const actionType =
			request === "Return Requested"
				? "return"
				: request === "Disposal Requested"
					? "disposal"
					: request === "Loss Reported"
						? "lost"
						: "damaged"

		const reportDate = new Date().toISOString().slice(0, 10)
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
		})
		const hasExpiry = row.batchAllocations.find(batch => Boolean(batch.expiryDate))?.expiryDate
		if (hasExpiry) params.set("expiryDate", hasExpiry.slice(0, 10))

		const issuedQty = Number.isFinite(row.issuedQty) ? row.issuedQty : Number(row.issuedQty ?? 0)
		const prepareRpciParams = () => {
			const onHandPerCount = actionType === "lost" ? "0" : String(Math.max(issuedQty, 0))
			const shortageOverage = actionType === "lost" ? String(-Math.max(issuedQty, 0)) : "0"
			params.set("lineArticle", row.category)
			params.set("lineDescription", row.description)
			params.set("lineStockNo", row.stockNo)
			params.set("lineUnitOfMeasure", row.unit)
			params.set("lineBalancePerCard", String(Math.max(issuedQty, 0)))
			params.set("lineUnitValue", "0")
			params.set("lineOnHandPerCount", onHandPerCount)
			params.set("lineShortageOverage", shortageOverage)
		}

		if (actionType === "return") {
			if (isSemiExpendableCategory(row.category)) {
				router.push(`/reports/rrsp?${params.toString()}`)
				return
			}
			if (isPpeCategory(row.category)) {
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
				setWorkbenchFormPrefill(
					params,
					"reasonForTransfer",
					"Returned to supply based on end-user request."
				)
				setWorkbenchTablePrefill(params, "dateAcquired", row.issuedAt.slice(0, 10) || reportDate)
				setWorkbenchTablePrefill(params, "propertyNo", row.stockNo)
				setWorkbenchTablePrefill(params, "description", row.description)
				setWorkbenchTablePrefill(params, "amount", "0")
				setWorkbenchTablePrefill(params, "conditionOfPpe", "Serviceable")
				router.push(`/reports/ptr?${params.toString()}`)
				return
			}
			prepareRpciParams()
			params.set("lineRemarks", "Return requested by end user.")
			router.push(`/reports/rpci?${params.toString()}`)
			return
		}

		if (actionType === "lost") {
			if (isSemiExpendableCategory(row.category)) {
				params.set("statusOfProperty", "Lost")
				router.push(`/reports/rlsddsp?${params.toString()}`)
				return
			}
			if (isPpeCategory(row.category)) {
				setWorkbenchFormPrefill(params, "entityName", row.officeName)
				setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
				setWorkbenchFormPrefill(params, "departmentOffice", row.division)
				setWorkbenchFormPrefill(params, "accountableOfficer", row.requestedByName)
				setWorkbenchFormPrefill(params, "designation", "End User")
				setWorkbenchFormPrefill(params, "policeNotified", "No")
				setWorkbenchFormPrefill(params, "policeNotifiedDate", reportDate)
				setWorkbenchFormPrefill(params, "parNo", row.risNo)
				setWorkbenchFormPrefill(params, "parDate", row.issuedAt.slice(0, 10) || reportDate)
				setWorkbenchFormPrefill(params, "statusOfProperty", "Lost")
				setWorkbenchFormPrefill(params, "propertyNo", row.stockNo)
				setWorkbenchFormPrefill(params, "description", row.description)
				setWorkbenchFormPrefill(params, "acquisitionCost", "0")
				setWorkbenchFormPrefill(params, "circumstance", "End user reported item as lost.")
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
			prepareRpciParams()
			params.set("lineRemarks", "Item reported lost by end user.")
			router.push(`/reports/rpci?${params.toString()}`)
			return
		}

		if (actionType === "damaged") {
			if (isSemiExpendableCategory(row.category)) {
				params.set("statusOfProperty", "Damaged")
				router.push(`/reports/rlsddsp?${params.toString()}`)
				return
			}
			if (isPpeCategory(row.category)) {
				setWorkbenchFormPrefill(params, "entityName", row.officeName)
				setWorkbenchFormPrefill(params, "fundCluster", row.fundCluster)
				setWorkbenchFormPrefill(params, "departmentOffice", row.division)
				setWorkbenchFormPrefill(params, "accountableOfficer", row.requestedByName)
				setWorkbenchFormPrefill(params, "designation", "End User")
				setWorkbenchFormPrefill(params, "policeNotified", "No")
				setWorkbenchFormPrefill(params, "policeNotifiedDate", reportDate)
				setWorkbenchFormPrefill(params, "parNo", row.risNo)
				setWorkbenchFormPrefill(params, "parDate", row.issuedAt.slice(0, 10) || reportDate)
				setWorkbenchFormPrefill(params, "statusOfProperty", "Damaged")
				setWorkbenchFormPrefill(params, "propertyNo", row.stockNo)
				setWorkbenchFormPrefill(params, "description", row.description)
				setWorkbenchFormPrefill(params, "acquisitionCost", "0")
				setWorkbenchFormPrefill(params, "circumstance", "End user reported item as damaged.")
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
			if (isSuppliesCategory(row.category)) {
				router.push(`/reports/wmr?${params.toString()}`)
				return
			}
			prepareRpciParams()
			params.set("lineRemarks", "Item reported damaged by end user.")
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

	function refreshAndGetRelatedBatches(row: IssuedItemLog) {
		const refreshed = expiryBatches.map(batch => ({
			...batch,
			status: computeBatchStatus(batch.expiryDate),
		}))
		setExpiryBatches(refreshed)
		const allocatedBatchNos = new Set(row.batchAllocations.map(allocation => allocation.batchNo))
		return refreshed.filter(batch => {
			if (batch.itemCode !== row.stockNo) return false
			if (allocatedBatchNos.size === 0) return true
			return allocatedBatchNos.has(batch.batchNo)
		})
	}

	function markAsReturned(rowId: string) {
		setSupplyRows(prev => prev.map(row => (row.id === rowId ? { ...row, status: "Returned" } : row)))
		setEnduserRows(prev => prev.map(row => (row.id === rowId ? { ...row, status: "Returned" } : row)))
	}

	function createPtrLocal(row: IssuedItemLog, transferType: string, reason: string) {
		const now = new Date().toISOString()
		const ptrNo = generateId("PTR")
		setPtrRows(prev => [
			{
				id: ptrNo,
				values: {
					entityName: row.officeName,
					fundCluster: row.fundCluster,
					fromAccountableOfficerAgencyFundCluster: row.requestedByName,
					toAccountableOfficerAgencyFundCluster: row.issuedBy,
					ptrDate: now.slice(0, 10),
					transferType,
					othersSpecify: "",
					reasonForTransfer: reason,
				},
				tableRows: [
					{
						dateAcquired: row.issuedAt.slice(0, 10),
						propertyNo: row.stockNo,
						description: row.description,
						amount: "0",
						conditionOfPpe: "Serviceable",
					},
				],
				status: "Draft",
				updatedAt: now,
				updatedBy: row.issuedBy || "supply.officer",
			},
			...prev,
		])
		return ptrNo
	}

	function createRlsddpLocal(row: IssuedItemLog, statusOfProperty: string, circumstance: string) {
		const now = new Date().toISOString()
		const rlsddpNo = generateId("RLSDDP")
		setRlsddpRows(prev => [
			{
				id: rlsddpNo,
				values: {
					entityName: row.officeName,
					fundCluster: row.fundCluster,
					departmentOffice: row.division,
					accountableOfficer: row.requestedByName,
					designation: "End User",
					policeNotified: "No",
					policeNotifiedDate: now.slice(0, 10),
					rlsddpNo,
					rlsddpDate: now.slice(0, 10),
					parNo: row.risNo,
					parDate: now.slice(0, 10),
					statusOfProperty,
					propertyNo: row.stockNo,
					description: row.description,
					acquisitionCost: "0",
					circumstance,
					accountableOfficerSignature: row.requestedByName,
					governmentIssuedId: "",
					idNo: "",
					dateIssued: now.slice(0, 10),
					immediateSupervisorSignature: row.issuedBy,
					immediateSupervisorDate: now.slice(0, 10),
					docNo: "",
					pageNo: "",
					bookNo: "",
					notaryPublic: "",
				},
				status: "Draft",
				updatedAt: now,
				updatedBy: row.issuedBy || "supply.officer",
			},
			...prev,
		])
		return rlsddpNo
	}

	async function handleReturn(row: IssuedItemLog) {
		if (row.status === "Returned") {
			toast.info("Item is already marked as returned.")
			return
		}

		const loadingId = toast.loading("Processing return...")
		const reportDate = new Date().toISOString().slice(0, 10)

		try {
			if (isSemiExpendableCategory(row.category)) {
				const icsNo = findIcsNoForRow(row)
				const created = await createRrspMutation.mutateAsync({
					entityName: row.officeName,
					reportDate,
					returnedBy: row.requestedByName,
					returnedDate: reportDate,
					receivedBy: row.issuedBy || "Supply Officer",
					receivedDate: reportDate,
					itemCode: row.stockNo,
					itemName: row.description,
					itemDescription: row.description,
					quantity: String(row.issuedQty),
					icsNo: icsNo || undefined,
					endUser: row.requestedByName,
					remarks: `Returned item from ${row.risNo}`,
					items: [
						{
							itemDescription: row.description,
							quantity: String(row.issuedQty),
							icsNo: icsNo || undefined,
							endUser: row.requestedByName,
							remarks: `Returned item from ${row.risNo}`,
						},
					],
				})
				pushNotification(
					"RRSP Created",
					`${created.rrspNo} was created for returned item ${row.stockNo}.`,
					"all"
				)
			} else if (isPpeCategory(row.category)) {
				const ptrNo = createPtrLocal(row, "Reassignment", `Return to supply from ${row.requestedByName}`)
				pushNotification("PTR Created", `${ptrNo} was created for returned PPE ${row.stockNo}.`, "all")
			} else if (isSuppliesCategory(row.category)) {
				pushNotification(
					"Supply Return Logged",
					`${row.stockNo} was returned and is available for RPCI / expiry monitoring.`,
					"all"
				)
			}

			markAsReturned(row.id)
			pushNotification("Item Returned", `${row.stockNo} from ${row.risNo} was marked as returned.`, "all")
			toast.success("Return processed successfully.", { id: loadingId })
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to process return."
			toast.error(message, { id: loadingId })
		}
	}

	async function handleTransfer(row: IssuedItemLog) {
		const loadingId = toast.loading("Creating transfer report...")
		const reportDate = new Date().toISOString().slice(0, 10)

		try {
			if (isSemiExpendableCategory(row.category)) {
				const icsNo = findIcsNoForRow(row)
				const created = await createItrMutation.mutateAsync({
					entityName: row.officeName,
					fundCluster: row.fundCluster,
					fromAccountableOfficer: row.requestedByName,
					toAccountableOfficer: row.issuedBy || "Supply Officer",
					transferDate: reportDate,
					transferType: "Reassignment",
					items: [
						{
							dateAcquired: row.issuedAt.slice(0, 10),
							itemNo: row.stockNo,
							icsNo: icsNo || undefined,
							icsDate: reportDate,
							description: row.description,
							amount: "0",
							conditionOfInventory: "Serviceable",
						},
					],
				})
				pushNotification("ITR Created", `${created.itrNo} was created for ${row.stockNo}.`, "all")
			} else if (isPpeCategory(row.category)) {
				const ptrNo = createPtrLocal(row, "Reassignment", `Transfer from ${row.requestedByName}`)
				pushNotification("PTR Created", `${ptrNo} was created for ${row.stockNo}.`, "all")
			} else {
				pushNotification(
					"Supply Transfer Logged",
					`${row.stockNo} transfer was logged. Use Conduct RPCI for supply reconciliation.`,
					"all"
				)
			}

			toast.success("Transfer report created.", { id: loadingId })
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to create transfer report."
			toast.error(message, { id: loadingId })
		}
	}

	async function handleLoss(row: IssuedItemLog) {
		const loadingId = toast.loading("Creating loss/damage report...")
		const reportDate = new Date().toISOString().slice(0, 10)

		try {
			if (isSemiExpendableCategory(row.category)) {
				const icsNo = findIcsNoForRow(row)
				const created = await createRlsddspMutation.mutateAsync({
					entityName: row.officeName,
					fundCluster: row.fundCluster,
					departmentOffice: row.division,
					accountableOfficer: row.requestedByName,
					designation: "End User",
					policeNotified: "No",
					rlsddspDate: reportDate,
					icsNo: icsNo || undefined,
					icsDate: reportDate,
					statusOfProperty: "Lost",
					propertyNo: row.stockNo,
					description: row.description,
					acquisitionCost: "0",
					circumstances: `Reported lost/damaged from ${row.risNo}.`,
					accountableOfficerSignature: row.requestedByName,
					accountableOfficerDate: reportDate,
					immediateSupervisorSignature: row.issuedBy,
					immediateSupervisorDate: reportDate,
					swornDate: reportDate,
				})
				pushNotification("RLSDDSP Created", `${created.rlsddspNo} was created for ${row.stockNo}.`, "all")
			} else if (isPpeCategory(row.category)) {
				const rlsddpNo = createRlsddpLocal(
					row,
					"Lost",
					`Reported lost/damaged from issued item ${row.risNo}.`
				)
				pushNotification("RLSDDP Created", `${rlsddpNo} was created for ${row.stockNo}.`, "all")
			} else {
				pushNotification(
					"Supply Loss Logged",
					`${row.stockNo} loss/damage was logged. Use WMR for disposal of expired/damaged supplies.`,
					"all"
				)
			}

			toast.success("Loss/damage report created.", { id: loadingId })
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to create loss report."
			toast.error(message, { id: loadingId })
		}
	}

	async function handleSuppliesRpci(row: IssuedItemLog) {
		const loadingId = toast.loading("Conducting RPCI...")
		const asAtDate = new Date().toISOString().slice(0, 10)
		try {
			const relatedBatches = refreshAndGetRelatedBatches(row)
			const balancePerCard = relatedBatches.reduce((sum, batch) => sum + Math.max(0, batch.onHand), 0)
			const expiredLots = relatedBatches.filter(batch => batch.status === "Expired")
			const nearExpiryLots = relatedBatches.filter(batch => batch.status === "Near Expiry")

			const created = await createRpciMutation.mutateAsync({
				typeOfInventory: "Supplies",
				asAtDate,
				fundCluster: row.fundCluster,
				nameOfAccountableOfficer: row.requestedByName,
				officialDesignation: "End User",
				entityName: row.officeName,
				lines: [
					{
						article: row.stockNo,
						description: row.description,
						stockNo: row.stockNo,
						unitOfMeasure: row.unit,
						balancePerCard: String(balancePerCard),
						unitValue: "0",
						onHandPerCount: String(balancePerCard),
						shortageOverage: "0",
						remarks: `Generated from issued item ${row.risNo}`,
					},
				],
			})

			pushNotification("RPCI Created", `${created.rpciNo} was created for supply item ${row.stockNo}.`, "all")

			if (expiredLots.length > 0 || nearExpiryLots.length > 0) {
				pushNotification(
					"Expiry Monitoring Alert",
					`${row.stockNo}: ${expiredLots.length} expired and ${nearExpiryLots.length} near-expiry lot(s) found.`,
					"all"
				)
			}
			toast.success("RPCI created successfully.", { id: loadingId })
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to create RPCI report."
			toast.error(message, { id: loadingId })
		}
	}

	async function handleSuppliesWmr(row: IssuedItemLog) {
		const loadingId = toast.loading("Creating WMR...")
		const reportDate = new Date().toISOString().slice(0, 10)

		try {
			const relatedBatches = refreshAndGetRelatedBatches(row)
			const expiredLots = relatedBatches.filter(batch => batch.status === "Expired")
			if (expiredLots.length === 0) {
				toast.error("No expired lots found for this supply item yet.", { id: loadingId })
				return
			}

			const expiredQty = expiredLots.reduce((sum, batch) => sum + Math.max(0, batch.onHand), 0)
			const wmrNo = `REPORTS-WMR-${new Date().toISOString().replace(/\D/g, "").slice(-6)}`
			const description = `Expired lots: ${expiredLots
				.map(batch => `${batch.batchNo} (${batch.onHand})`)
				.join(", ")}`

			const response = await fetch("/api/v1/waste-material-reports", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				cache: "no-store",
				body: JSON.stringify({
					wmrNo,
					schoolStorageName: row.officeName,
					reportDate,
					sourceProcess: "Expiry Monitoring",
					wasteType: "Expired Supplies",
					quantity: String(expiredQty),
					assessedValue: "0",
					disposition: "Disposal",
					referenceDoc: row.risNo,
					status: "Draft",
					items: [
						{
							item: row.description,
							quantity: String(expiredQty),
							description,
							recordOfSales: "",
							officialReceiptNo: "",
							saleDate: null,
							amount: "0",
						},
					],
				}),
			})

			if (!response.ok) {
				const errorBody = (await response.json().catch(() => ({}))) as { message?: string }
				throw new Error(errorBody.message ?? `HTTP ${response.status}`)
			}
			const created = (await response.json()) as { wmrNo?: string }

			pushNotification(
				"WMR Created",
				`${created.wmrNo ?? wmrNo} was created for expired supply item ${row.stockNo}.`,
				"all"
			)
			toast.success("WMR created successfully.", { id: loadingId })
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to create WMR."
			toast.error(message, { id: loadingId })
		}
	}

	async function runAction(row: IssuedItemLog, action: "return" | "transfer" | "loss" | "rpci" | "wmr") {
		if (processingId) {
			toast.info("Another action is in progress. Please wait.")
			return
		}
		setProcessingId(row.id)
		try {
			if (action === "return") {
				await handleReturn(row)
			} else if (action === "transfer") {
				await handleTransfer(row)
			} else if (action === "loss") {
				await handleLoss(row)
			} else if (action === "rpci") {
				await handleSuppliesRpci(row)
			} else {
				await handleSuppliesWmr(row)
			}
		} finally {
			setProcessingId(null)
		}
	}

	function getRowActions(row: IssuedItemLog) {
		if (row.status === "Returned") return []
		if (row.endUserActionStatus) {
			const label =
				row.endUserActionStatus === "Return Requested"
					? "Open Return Report Form"
					: row.endUserActionStatus === "Disposal Requested"
						? "Open Disposal Report Form"
						: row.endUserActionStatus === "Loss Reported"
							? "Open Loss Report Form"
							: "Open Damage Report Form"
			return [
				{
					label,
					onClick: (target: IssuedItemLog) => {
						openRequestedReportForm(target)
					},
				},
			]
		}
		if (isSuppliesCategory(row.category)) {
			return [
				{
					label: "Conduct RPCI",
					onClick: (target: IssuedItemLog) => {
						void runAction(target, "rpci")
					},
				},
				{
					label: "Create WMR (Expired)",
					onClick: (target: IssuedItemLog) => {
						void runAction(target, "wmr")
					},
				},
				{
					label: "Return",
					onClick: (target: IssuedItemLog) => {
						void runAction(target, "return")
					},
				},
			]
		}
		return [
			{
				label: "Return",
				onClick: (target: IssuedItemLog) => {
					void runAction(target, "return")
				},
			},
			{
				label: "Transfer",
				onClick: (target: IssuedItemLog) => {
					void runAction(target, "transfer")
				},
			},
			{
				label: "Report Lost/Damaged",
				onClick: (target: IssuedItemLog) => {
					void runAction(target, "loss")
				},
			},
		]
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

	if (userRole !== "supply" && userRole !== "superadmin") {
		return (
			<PsmsModulePage
				title="Issued Items Tracker"
				description="Track all issued items, requester details, barcode data, and allocated batches."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only `supply` accounts can view this page.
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
						<select
							value={statusFilter}
							onChange={event =>
								setStatusFilter(event.target.value as "All" | "Issued" | "Returned")
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Status</option>
							<option value="Issued">Issued</option>
							<option value="Returned">Returned</option>
						</select>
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
								{paginatedRows.map(row => (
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
											<DataTableRowActions
												row={row}
												customActions={getRowActions(row)}
											/>
										</td>
									</tr>
								))}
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
		</PsmsModulePage>
	)
}
