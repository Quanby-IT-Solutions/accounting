"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import {
	extractAppRoleOrDefault,
	extractLegacyAccessRoleOrDefault,
	extractUserId,
	extractUserName,
	getAppRoleDefaultPosition,
} from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useActOnDocumentApprovalMutation,
	useSubmitDocumentApprovalMutation,
} from "@/features/approvals/api/use-document-approvals"
import {
	useCreateFinanceRecordMutation,
	useFinanceModuleRecordsQuery,
	useSetFinanceStatusMutation,
} from "@/features/finance-core/api/use-finance-module"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useItemsQuery } from "@/features/gam/items/api/use-items"
import {
	useCreatePurchaseRequestMutation,
	useDeletePurchaseRequestMutation,
	usePurchaseRequestsQuery,
	useUpdatePurchaseRequestMutation,
} from "@/features/gam/purchase-request/api/use-purchase-request"

import { PrDocumentPreview } from "./components/pr-document-preview"
import { PrViewModal } from "./components/pr-view-modal"
import type { PrItem, PrRecord, PrStatus } from "./components/purchase-request-types"

type PlanningPpmpRecord = {
	id: string
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	createdById?: string | null
	createdByName?: string | null
	preparedBy: string
	status: string
}

type PlanningAppItem = {
	id: string
	code: string
	procurementProject: string
	pmoEndUser: string
	sourceOfFunds: string
	estimatedBudgetMooe: string
	estimatedBudgetCo: string
	remarks: string
	ppmpReferenceNo?: string
}

type PlanningAppRecord = {
	id: string
	appNo: string
	fiscalYear: string
	status: string
	items: PlanningAppItem[]
}

type EligibleBudgetOption = {
	key: string
	ppmpNo?: string
	appNo: string
	appItemId: string
	appItemCode: string
	projectTitle: string
	department: string
	fiscalYear: string
	allocationReferenceNo: string
	fundReleaseReferenceNo: string
	fundCluster: string
	fundSource: string
	fundType: string
	responsibilityCenterCode: string
	releasedBudgetAmount: number
	utilizedAmount: number
	remainingAmount: number
}

const EMPTY_BASIC_FORM = {
	projectTitle: "",
	purpose: "",
	entityName: "",
	fundCluster: "",
	fundSource: "",
	fundType: "",
	officeSection: "General Services",
	responsibilityCenterCode: "",
	requestedBy: "",
	designation: "",
	approvedBy: "",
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

function extractDesignation(user: unknown): string | null {
	if (!user || typeof user !== "object") return null
	const keys = ["designation", "position", "positionTitle", "jobTitle", "title"] as const
	for (const key of keys) {
		const value = (user as Record<string, unknown>)[key]
		if (typeof value === "string" && value.trim().length > 0) return value.trim()
	}
	return null
}

function defaultDesignationByRole(role: string | null) {
	return getAppRoleDefaultPosition(extractAppRoleOrDefault({ role }))
}

function mapApprovalStatusToPrStatus(status: string): PrStatus {
	if (status === "Approved") return "Approved"
	if (
		status === "Draft" ||
		status === "Returned" ||
		status === "Rejected" ||
		status === "Cancelled"
	) {
		return "Draft"
	}
	return "Submitted"
}

function parseCurrencyValue(value: string | number | null | undefined) {
	return Number(value ?? 0) || 0
}

function normalizeDepartmentName(value: string | null | undefined) {
	return (value ?? "")
		.toLowerCase()
		.replace(/\b(division|office|unit|department)\b/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function departmentNamesMatch(left: string | null | undefined, right: string | null | undefined) {
	const normalizedLeft = normalizeDepartmentName(left)
	const normalizedRight = normalizeDepartmentName(right)
	return normalizedLeft.length > 0 && normalizedLeft === normalizedRight
}

function getAppItemBudget(item: PlanningAppItem) {
	return parseCurrencyValue(item.estimatedBudgetMooe) + parseCurrencyValue(item.estimatedBudgetCo)
}

function deriveFundCluster(item: PlanningAppItem) {
	return item.sourceOfFunds.toLowerCase().includes("special")
		? "Special Account"
		: item.sourceOfFunds.toLowerCase().includes("trust")
			? "Trust Fund"
			: "Regular Agency Fund"
}

function deriveFundSource(item: PlanningAppItem) {
	return parseCurrencyValue(item.estimatedBudgetCo) > 0 ? "Capital Outlay" : "MOOE"
}

function deriveFundType(item: PlanningAppItem) {
	return item.sourceOfFunds.toLowerCase().includes("special")
		? "Special Purpose Fund"
		: "General Fund"
}

function deriveResponsibilityCenterCode(appNo: string, itemId: string) {
	return `${appNo}-${itemId}`.replace(/[^A-Z0-9-]/gi, "").slice(0, 30)
}

export default function Page() {
	const query = usePurchaseRequestsQuery()
	const { data: session } = authClient.useSession()
	const userRole = extractAppRoleOrDefault(session?.user)
	const accessRole = extractLegacyAccessRoleOrDefault(session?.user)
	const userId = extractUserId(session?.user) ?? undefined
	const requesterName = extractUserName(session?.user) ?? "Department User"
	const requesterDesignation =
		extractDesignation(session?.user) ?? defaultDesignationByRole(userRole)
	const { data: apiCatalogItems = [] } = useItemsQuery()
	const createMutation = useCreatePurchaseRequestMutation()
	const updateMutation = useUpdatePurchaseRequestMutation()
	const deleteMutation = useDeletePurchaseRequestMutation()
	const submitApprovalMutation = useSubmitDocumentApprovalMutation()
	const actApprovalMutation = useActOnDocumentApprovalMutation()
	const createExpenditureMutation = useCreateFinanceRecordMutation("expenditureReports")
	const setExpenditureStatusMutation = useSetFinanceStatusMutation("expenditureReports")
	const { value: ppmpRecords } = useGamCollectionState<PlanningPpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: appRecords } = useGamCollectionState<PlanningAppRecord[]>({
		moduleKey: "enduser-app",
		collectionKey: "rows",
		initialValue: [],
	})
	const currentFiscalYear = String(new Date().getFullYear())
	const budgetAllocationQuery = useFinanceModuleRecordsQuery("budgetAllocations", {
		fiscalYear: currentFiscalYear,
	})
	const fundReleaseQuery = useFinanceModuleRecordsQuery("fundReleases", {
		fiscalYear: currentFiscalYear,
	})
	const expenditureReportsQuery = useFinanceModuleRecordsQuery("expenditureReports", {
		fiscalYear: currentFiscalYear,
	})

	const catalogItems = apiCatalogItems

	const allRecords = query.data ?? []
	const canSeeAllPurchaseRequests = userRole === "super_administrator"
	const records = useMemo(() => {
		if (canSeeAllPurchaseRequests) {
			return allRecords
		}
		if (accessRole === "supply") {
			return allRecords.filter(record => record.status !== "Draft")
		}
		if (accessRole !== "enduser") {
			return allRecords.filter(record => record.status !== "Draft")
		}
		return allRecords
	}, [accessRole, allRecords, canSeeAllPurchaseRequests])

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<PrStatus>(
		accessRole === "supply" ? "Submitted" : "Draft"
	)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<PrItem[]>([])
	const [itemDraft, setItemDraft] = useState({
		useManualEntry: false,
		itemId: "",
		stockNo: "",
		unit: "",
		description: "",
		quantity: "1",
		unitCost: "0",
	})
	const [formError, setFormError] = useState<string | null>(null)
	const [viewRecord, setViewRecord] = useState<PrRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)
	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editRecordId, setEditRecordId] = useState<string | null>(null)
	const [editBasicForm, setEditBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [editItems, setEditItems] = useState<PrItem[]>([])
	const [editItemDraft, setEditItemDraft] = useState({
		useManualEntry: false,
		itemId: "",
		stockNo: "",
		unit: "",
		description: "",
		quantity: "1",
		unitCost: "0",
	})
	const [editActiveTab, setEditActiveTab] = useState("basic")
	const [editError, setEditError] = useState<string | null>(null)
	const [approveTargetPrNo, setApproveTargetPrNo] = useState<string | null>(null)
	const [approveConfirmWord, setApproveConfirmWord] = useState("")
	const [approveError, setApproveError] = useState<string | null>(null)
	const [selectedBudgetKey, setSelectedBudgetKey] = useState("")

	const approvedApps = useMemo(
		() => appRecords.filter(record => record.status === "Approved"),
		[appRecords]
	)
	const accessiblePpmps = useMemo(() => {
		const consolidated = ppmpRecords.filter(record => record.status === "Consolidated")
		if (accessRole !== "enduser") return consolidated
		return consolidated.filter(record => {
			if (userId && record.createdById === userId) return true
			return record.createdByName === requesterName || record.preparedBy === requesterName
		})
	}, [accessRole, ppmpRecords, requesterName, userId])
	const releasedAllocations = useMemo(
		() => (budgetAllocationQuery.data ?? []).filter(record => record.status === "Released"),
		[budgetAllocationQuery.data]
	)
	const releasedFundReleases = useMemo(
		() => (fundReleaseQuery.data ?? []).filter(record => record.status === "Released"),
		[fundReleaseQuery.data]
	)
	const eligibleBudgetOptions = useMemo(() => {
		const accessiblePpmpNos = new Set(accessiblePpmps.map(record => record.ppmpNo))
		const accessibleDepartments = new Set(
			accessiblePpmps.map(record => normalizeDepartmentName(record.endUserUnit)).filter(Boolean)
		)
		const expenditureReports = expenditureReportsQuery.data ?? []

		return approvedApps.flatMap(appRecord =>
			appRecord.items.flatMap(item => {
				const ppmpNo = item.ppmpReferenceNo
				if (accessRole === "enduser") {
					const matchesPpmp = ppmpNo
						? accessiblePpmpNos.has(ppmpNo)
						: accessibleDepartments.has(normalizeDepartmentName(item.pmoEndUser))
					if (!matchesPpmp) return []
				}

				const allocation =
					releasedAllocations.find(
						record =>
							record.sourceDocumentType === "APP" &&
							record.sourceDocumentNo === appRecord.appNo &&
							departmentNamesMatch(record.department, item.pmoEndUser)
					) ??
					releasedAllocations.find(
						record =>
							record.fiscalYear === appRecord.fiscalYear &&
							departmentNamesMatch(record.department, item.pmoEndUser)
					)

				if (!allocation) return []

				const fundRelease = releasedFundReleases.find(
					record => record.sourceAllocationRef === allocation.referenceNo
				)
				if (!fundRelease) return []

				const releasedBudgetAmount = parseCurrencyValue(
					fundRelease.totalAmount || allocation.totalAmount
				)
				const utilizedAmount = expenditureReports
					.filter(record => {
						if (record.linkedFundReleaseRef !== fundRelease.referenceNo) return false
						return ["For Review", "Approved", "Released", "Audited"].includes(record.status)
					})
					.reduce((sum, record) => sum + parseCurrencyValue(record.totalAmount), 0)
				const remainingAmount = Math.max(releasedBudgetAmount - utilizedAmount, 0)

				return [
					{
						key: `${appRecord.id}:${item.id}:${allocation.referenceNo}`,
						ppmpNo,
						appNo: appRecord.appNo,
						appItemId: item.id,
						appItemCode: item.code,
						projectTitle: item.procurementProject,
						department: item.pmoEndUser,
						fiscalYear: appRecord.fiscalYear,
						allocationReferenceNo: allocation.referenceNo,
						fundReleaseReferenceNo: fundRelease.referenceNo,
						fundCluster: deriveFundCluster(item),
						fundSource: deriveFundSource(item),
						fundType: deriveFundType(item),
						responsibilityCenterCode: deriveResponsibilityCenterCode(appRecord.appNo, item.id),
						releasedBudgetAmount,
						utilizedAmount,
						remainingAmount,
					},
				]
			})
		)
	}, [
		accessRole,
		accessiblePpmps,
		approvedApps,
		expenditureReportsQuery.data,
		releasedAllocations,
		releasedFundReleases,
	])
	const selectedBudgetOption = useMemo(
		() => eligibleBudgetOptions.find(option => option.key === selectedBudgetKey) ?? null,
		[eligibleBudgetOptions, selectedBudgetKey]
	)
	const budgetSummary = useMemo(
		() => ({
			released: eligibleBudgetOptions.reduce((sum, option) => sum + option.releasedBudgetAmount, 0),
			utilized: eligibleBudgetOptions.reduce((sum, option) => sum + option.utilizedAmount, 0),
			remaining: eligibleBudgetOptions.reduce((sum, option) => sum + option.remainingAmount, 0),
		}),
		[eligibleBudgetOptions]
	)

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchedStatus = record.status === statusFilter
			const text =
				`${record.prNo} ${record.projectTitle} ${record.officeSection} ${record.fundCluster}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [records, search, statusFilter])

	const metrics = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
		}
	}, [records])

	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	useEffect(() => {
		if (accessRole === "enduser") {
			setStatusFilter("Draft")
			return
		}
		setStatusFilter("Submitted")
	}, [accessRole])

	useEffect(() => {
		if (isCreateOpen) return
		setBasicForm(prev => ({
			...prev,
			requestedBy: requesterName,
			designation: requesterDesignation,
		}))
	}, [requesterDesignation, requesterName, isCreateOpen])

	const totalCost = useMemo(() => {
		return items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitCost), 0)
	}, [items])

	const editTotalCost = useMemo(() => {
		return editItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitCost), 0)
	}, [editItems])

	function applyBudgetOption(option: EligibleBudgetOption | null) {
		if (!option) return
		setSelectedBudgetKey(option.key)
		setBasicForm(prev => ({
			...prev,
			projectTitle: option.projectTitle,
			purpose: `Procurement request under approved ${option.appNo}${option.ppmpNo ? ` and consolidated ${option.ppmpNo}` : ""}.`,
			entityName: "Quanby",
			fundCluster: option.fundCluster,
			fundSource: option.fundSource,
			fundType: option.fundType,
			officeSection: option.department,
			responsibilityCenterCode: option.responsibilityCenterCode,
			requestedBy: requesterName,
			designation: requesterDesignation,
			approvedBy: "",
		}))
	}

	function openCreateModal() {
		if (accessRole !== "enduser") {
			toast.error("Only End User can create Purchase Requests.")
			return
		}
		if (eligibleBudgetOptions.length === 0) {
			toast.error("No released APP budget is available for your consolidated PPMP yet.")
			return
		}
		const initialBudgetOption = eligibleBudgetOptions[0] ?? null
		setBasicForm({
			...EMPTY_BASIC_FORM,
			requestedBy: requesterName,
			designation: requesterDesignation,
			approvedBy: "",
		})
		setSelectedBudgetKey(initialBudgetOption?.key ?? "")
		setItems([])
		setItemDraft({
			useManualEntry: false,
			itemId: "",
			stockNo: "",
			unit: "",
			description: "",
			quantity: "1",
			unitCost: "0",
		})
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
		applyBudgetOption(initialBudgetOption)
	}

	function resetCreateForm() {
		setBasicForm({
			...EMPTY_BASIC_FORM,
			requestedBy: requesterName,
			designation: requesterDesignation,
			approvedBy: "",
		})
		setSelectedBudgetKey("")
		setItems([])
		setItemDraft({
			useManualEntry: false,
			itemId: "",
			stockNo: "",
			unit: "",
			description: "",
			quantity: "1",
			unitCost: "0",
		})
		setFormError(null)
		setActiveTab("basic")
	}

	function addItem() {
		setFormError(null)

		// Validate catalog selection vs manual entry
		if (!itemDraft.useManualEntry && !itemDraft.itemId) {
			setFormError("Please select an item from the catalog or switch to manual entry.")
			return
		}

		if (itemDraft.useManualEntry && itemDraft.description.trim().length === 0) {
			setFormError("Item description is required for manual entry.")
			return
		}

		const quantity = Number(itemDraft.quantity)
		const unitCost = itemDraft.useManualEntry ? Number(itemDraft.unitCost) : 0

		if (!Number.isFinite(quantity) || quantity <= 0) {
			setFormError("Item quantity must be greater than zero.")
			return
		}

		if (itemDraft.useManualEntry && (!Number.isFinite(unitCost) || unitCost < 0)) {
			setFormError("Unit cost must be non-negative.")
			return
		}

		let newItem

		if (itemDraft.useManualEntry) {
			// Manual entry mode
			newItem = {
				id: `ITEM-${String(items.length + 1).padStart(3, "0")}`,
				stockNo: itemDraft.stockNo.trim(),
				unit: itemDraft.unit.trim(),
				description: itemDraft.description.trim(),
				quantity: itemDraft.quantity,
				unitCost: itemDraft.unitCost,
			}
		} else {
			// Catalog selection mode
			const selectedItem = catalogItems.find(item => String(item.id) === itemDraft.itemId)
			if (!selectedItem) {
				setFormError("Selected item not found in catalog.")
				return
			}

			newItem = {
				id: `ITEM-${String(items.length + 1).padStart(3, "0")}`,
				itemId: selectedItem.id,
				stockNo: selectedItem.stockNo,
				unit: selectedItem.unit,
				description: selectedItem.description,
				quantity: itemDraft.quantity,
				unitCost: String((selectedItem as { unitCost?: string }).unitCost ?? "0"),
			}
		}

		setItems(prev => [...prev, newItem])
		setItemDraft({
			useManualEntry: false,
			itemId: "",
			stockNo: "",
			unit: "",
			description: "",
			quantity: "1",
			unitCost: "0",
		})
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(item => item.id !== id))
	}

	async function createPurchaseRequest() {
		setFormError(null)
		if (accessRole !== "enduser") {
			setFormError("Only End User can create Purchase Requests.")
			return false
		}
		if (!selectedBudgetOption) {
			setFormError("Select a released APP budget before creating the purchase request.")
			setActiveTab("basic")
			return false
		}
		if (
			basicForm.projectTitle.trim().length === 0 ||
			basicForm.purpose.trim().length === 0 ||
			basicForm.entityName.trim().length === 0 ||
			basicForm.fundCluster.trim().length === 0 ||
			basicForm.fundSource.trim().length === 0 ||
			basicForm.fundType.trim().length === 0 ||
			basicForm.officeSection.trim().length === 0
		) {
			setFormError("Complete all required basic information fields.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before creating the purchase request.")
			setActiveTab("items")
			return false
		}
		const reservedAmount = items.reduce(
			(sum, item) => sum + Number(item.quantity) * Number(item.unitCost),
			0
		)
		if (reservedAmount > selectedBudgetOption.remainingAmount) {
			setFormError(
				`Requested amount exceeds remaining released budget of ${formatCurrency(selectedBudgetOption.remainingAmount)}.`
			)
			setActiveTab("items")
			return false
		}

		try {
			const createdRecord = await createMutation.mutateAsync({
				projectTitle: basicForm.projectTitle.trim(),
				purpose: basicForm.purpose.trim(),
				entityName: basicForm.entityName.trim(),
				fundCluster: basicForm.fundCluster.trim(),
				fundSource: basicForm.fundSource.trim(),
				fundType: basicForm.fundType.trim(),
				officeSection: basicForm.officeSection.trim(),
				responsibilityCenterCode: basicForm.responsibilityCenterCode.trim() || undefined,
				requestedBy: requesterName,
				designation: requesterDesignation,
				approvedBy: undefined,
				ppmpNo: selectedBudgetOption.ppmpNo,
				appNo: selectedBudgetOption.appNo,
				appItemId: selectedBudgetOption.appItemId,
				appItemCode: selectedBudgetOption.appItemCode,
				allocationReferenceNo: selectedBudgetOption.allocationReferenceNo,
				fundReleaseReferenceNo: selectedBudgetOption.fundReleaseReferenceNo,
				releasedBudgetAmount: selectedBudgetOption.releasedBudgetAmount.toFixed(2),
				reservedAmount: reservedAmount.toFixed(2),
				items: items.map(item => ({
					stockNo: item.stockNo || undefined,
					unit: item.unit || undefined,
					description: item.description.trim(),
					quantity: String(Number(item.quantity) || 0),
					unitCost: String(Number(item.unitCost) || 0),
				})),
			})

			const createdExpenditure = await createExpenditureMutation.mutateAsync({
				title: `Disbursement for ${createdRecord.prNo}`,
				department: selectedBudgetOption.department,
				fiscalYear: selectedBudgetOption.fiscalYear,
				preparedBy: requesterName,
				preparedByDesignation: requesterDesignation,
				reviewedBy: "Accounting Officer",
				reviewedByDesignation: "Accounting Officer",
				approvedBy: "City Council",
				approvedByDesignation: "Procurement / BAC Officer",
				sourceDocumentType: "Purchase Request",
				sourceDocumentNo: createdRecord.prNo,
				linkedFundReleaseRef: selectedBudgetOption.fundReleaseReferenceNo,
				remarks: `Auto-recorded disbursement for ${createdRecord.prNo} against ${selectedBudgetOption.fundReleaseReferenceNo}.`,
				lineItems: items.map(item => ({
					accountCode: item.stockNo || undefined,
					particulars: item.description.trim(),
					amount: (Number(item.quantity) * Number(item.unitCost)).toFixed(2),
					quarter: "Full Year",
					fundSource: basicForm.fundType.trim() || "General Fund",
					remarks: selectedBudgetOption.appNo,
				})),
				createdById: userId,
			})
			await setExpenditureStatusMutation.mutateAsync({
				id: createdExpenditure.referenceNo,
				status: "For Review",
				updatedById: userId,
			})
			await setExpenditureStatusMutation.mutateAsync({
				id: createdExpenditure.referenceNo,
				status: "Approved",
				updatedById: userId,
			})
			await setExpenditureStatusMutation.mutateAsync({
				id: createdExpenditure.referenceNo,
				status: "Released",
				updatedById: userId,
			})
			return true
		} catch (error) {
			setFormError(
				error instanceof Error
					? error.message
					: "Failed to save purchase request. Please try again."
			)
			return false
		}
	}

	async function updateStatus(prNo: string, status: PrStatus) {
		try {
			let resolvedStatus = status

			if (status === "Submitted") {
				if (accessRole !== "enduser") {
					toast.error("Only End User can submit Purchase Requests.")
					return
				}
				const approval = await submitApprovalMutation.mutateAsync({
					documentType: "PR",
					documentNo: prNo,
					documentPk: prNo,
					submittedById: userId,
				})
				resolvedStatus = mapApprovalStatusToPrStatus(approval.status)
			} else if (status === "Approved") {
				if (accessRole !== "supply") {
					toast.error("Only Supply can approve Purchase Requests.")
					return
				}
				// Ensure approval row exists and is in a valid state before acting.
				await submitApprovalMutation.mutateAsync({
					documentType: "PR",
					documentNo: prNo,
					documentPk: prNo,
					submittedById: userId,
				})
				await actApprovalMutation.mutateAsync({
					documentType: "PR",
					documentNo: prNo,
					action: "approve",
					actorRole: userRole as never,
					actorUserId: userId,
				})
				// Business rule: Supply approval finalizes PR to Approved.
				resolvedStatus = "Approved"
			}

			await updateMutation.mutateAsync({
				id: prNo,
				status: resolvedStatus,
				approvedBy: resolvedStatus === "Approved" ? requesterName : undefined,
			})
			toast.success(`PR status updated to ${resolvedStatus}.`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to update PR status.")
		}
	}

	function openApproveModal(prNo: string) {
		setApproveTargetPrNo(prNo)
		setApproveConfirmWord("")
		setApproveError(null)
	}

	async function confirmApprovePurchaseRequest() {
		if (!approveTargetPrNo) return
		if (approveConfirmWord.trim() !== "Confirm") {
			setApproveError('Type "Confirm" to proceed.')
			return
		}
		await updateStatus(approveTargetPrNo, "Approved")
		setApproveTargetPrNo(null)
		setApproveConfirmWord("")
		setApproveError(null)
	}

	async function deleteRecord(prNo: string) {
		try {
			await deleteMutation.mutateAsync({ id: prNo })
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to delete PR.")
		}
	}

	function openEditModal(record: PrRecord) {
		setEditRecordId(record.prNo)
		setEditBasicForm({
			projectTitle: record.projectTitle,
			purpose: record.purpose,
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			fundSource: record.fundSource,
			fundType: record.fundType,
			officeSection: record.officeSection,
			responsibilityCenterCode: record.responsibilityCenterCode,
			requestedBy: record.requestedBy,
			designation: record.designation,
			approvedBy: record.approvedBy,
		})
		setEditItems(record.items)
		setEditItemDraft({
			useManualEntry: false,
			itemId: "",
			stockNo: "",
			unit: "",
			description: "",
			quantity: "1",
			unitCost: "0",
		})
		setEditActiveTab("basic")
		setEditError(null)
		setIsEditOpen(true)
	}

	function addEditItem() {
		setEditError(null)
		if (!editItemDraft.useManualEntry && !editItemDraft.itemId) {
			setEditError("Please select an item from the catalog or switch to manual entry.")
			return
		}
		if (editItemDraft.useManualEntry && editItemDraft.description.trim().length === 0) {
			setEditError("Item description is required for manual entry.")
			return
		}
		const quantity = Number(editItemDraft.quantity)
		if (!Number.isFinite(quantity) || quantity <= 0) {
			setEditError("Item quantity must be greater than zero.")
			return
		}
		const unitCost = editItemDraft.useManualEntry ? Number(editItemDraft.unitCost) : 0
		if (editItemDraft.useManualEntry && (!Number.isFinite(unitCost) || unitCost < 0)) {
			setEditError("Unit cost must be non-negative.")
			return
		}
		let newItem: PrItem
		if (editItemDraft.useManualEntry) {
			newItem = {
				id: `ITEM-${String(editItems.length + 1).padStart(3, "0")}`,
				stockNo: editItemDraft.stockNo.trim(),
				unit: editItemDraft.unit.trim(),
				description: editItemDraft.description.trim(),
				quantity: editItemDraft.quantity,
				unitCost: editItemDraft.unitCost,
			}
		} else {
			const selected = catalogItems.find(item => String(item.id) === editItemDraft.itemId)
			if (!selected) {
				setEditError("Selected item not found in catalog.")
				return
			}
			newItem = {
				id: `ITEM-${String(editItems.length + 1).padStart(3, "0")}`,
				stockNo: selected.stockNo,
				unit: selected.unit,
				description: selected.description,
				quantity: editItemDraft.quantity,
				unitCost: String((selected as { unitCost?: string }).unitCost ?? "0"),
			}
		}
		setEditItems(prev => [...prev, newItem])
		setEditItemDraft({
			useManualEntry: false,
			itemId: "",
			stockNo: "",
			unit: "",
			description: "",
			quantity: "1",
			unitCost: "0",
		})
	}

	async function saveEditedPr() {
		if (!editRecordId) return
		setEditError(null)
		if (
			editBasicForm.projectTitle.trim().length === 0 ||
			editBasicForm.purpose.trim().length === 0 ||
			editBasicForm.entityName.trim().length === 0 ||
			editBasicForm.fundCluster.trim().length === 0 ||
			editBasicForm.officeSection.trim().length === 0
		) {
			setEditError("Complete all required basic information fields.")
			setEditActiveTab("basic")
			return
		}
		if (editItems.length === 0) {
			setEditError("Add at least one item.")
			setEditActiveTab("items")
			return
		}
		try {
			await updateMutation.mutateAsync({
				id: editRecordId,
				projectTitle: editBasicForm.projectTitle.trim(),
				purpose: editBasicForm.purpose.trim(),
				entityName: editBasicForm.entityName.trim(),
				fundCluster: editBasicForm.fundCluster.trim(),
				fundSource: editBasicForm.fundSource.trim() || undefined,
				fundType: editBasicForm.fundType.trim() || undefined,
				officeSection: editBasicForm.officeSection.trim(),
				responsibilityCenterCode: editBasicForm.responsibilityCenterCode.trim() || undefined,
				requestedBy: editBasicForm.requestedBy.trim() || undefined,
				designation: editBasicForm.designation.trim() || undefined,
				approvedBy: editBasicForm.approvedBy.trim() || undefined,
				items: editItems.map(item => ({
					stockNo: item.stockNo || undefined,
					unit: item.unit || undefined,
					description: item.description.trim(),
					quantity: String(Number(item.quantity) || 0),
					unitCost: String(Number(item.unitCost) || 0),
				})),
			})
			setIsEditOpen(false)
		} catch (error) {
			setEditError(
				error instanceof Error ? error.message : "Failed to save changes. Please try again."
			)
		}
	}

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Purchase Request"
			onCreate={openCreateModal}
			storyTitle="Purchase Request User Stories"
			story="As an End User, I want to create and track Purchase Requests so procurement can process needed items with complete controls and approvals."
			regulatoryBasis="GAM Volume II prescribed Purchase Request (PR) form."
			schemaTables={[
				{
					name: "purchase_requests",
					columns: [
						"id",
						"prNo",
						"projectTitle",
						"purpose",
						"entityName",
						"fundCluster",
						"fundSource",
						"fundType",
						"officeSection",
						"responsibilityCenterCode",
						"status",
						"requestedById",
						"approvedById",
						"officeId",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "purchase_request_items",
					columns: [
						"id",
						"purchaseRequestId",
						"lineNo",
						"stockNo",
						"unit",
						"itemDescription",
						"quantity",
						"unitCost",
						"totalCost",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			]}
			acceptanceChecks={[
				"Search and status filter are positioned above the PR table.",
				"PR records are listed with item totals and workflow status.",
				"Create action is available in the header and opens modal with document preview.",
			]}
		/>
	)

	if (query.isLoading) {
		return (
			<PsmsModulePage
				title="Purchase Request (PR)"
				description="Purchase Request (PR) management with modal creation workflow and live document preview."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Purchase Request (PR)"
			description="Purchase Request (PR) management with modal creation workflow and live document preview."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				{accessRole === "enduser" ? (
					<div className="space-y-2">
						<div className="grid gap-3 md:grid-cols-3">
							<ModuleMetricCard
								label="Enduser Released Budget"
								value={formatCurrency(budgetSummary.released)}
								icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
							/>
							<ModuleMetricCard
								label="Budget Used by PRs"
								value={formatCurrency(budgetSummary.utilized)}
								icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							/>
							<ModuleMetricCard
								label="Enduser Remaining Budget"
								value={formatCurrency(budgetSummary.remaining)}
								icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
							/>
						</div>
						<p className="text-muted-foreground text-xs">
							This enduser currently has {accessiblePpmps.length} consolidated PPMP project
							{accessiblePpmps.length === 1 ? "" : "s"} and {eligibleBudgetOptions.length} released
							annual budget line{eligibleBudgetOptions.length === 1 ? "" : "s"} available for
							purchase requests. Approved PRs and recorded disbursements automatically reduce the
							remaining budget shown above.
						</p>
					</div>
				) : null}
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total PR"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approval Pending"
						value={metrics.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as PrStatus)}
							items={[
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Submitted", label: "Approval Pending", count: metrics.submitted },
								{ value: "Approved", label: "Approved", count: metrics.approved },
							]}
						/>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search PR number, project, office"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PR No.</th>
									<th className="px-3 py-2 text-left">Project / Purpose</th>
									<th className="px-3 py-2 text-left">Office / Fund</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-right">Total</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.prNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="px-3 py-2">
											<p>{record.projectTitle}</p>
											<p className="text-muted-foreground text-xs">{record.purpose}</p>
										</td>
										<td className="text-muted-foreground px-3 py-2 text-xs">
											<p>{record.officeSection}</p>
											<p>{record.fundCluster}</p>
										</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(
												record.items.reduce(
													(sum, item) => sum + Number(item.quantity) * Number(item.unitCost),
													0
												)
											)}
										</td>
										<td className="px-3 py-2">
											<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record as unknown as PrRecord}
												onView={target => {
													setViewRecord(target as unknown as PrRecord)
													setIsViewOpen(true)
												}}
												onEdit={
													accessRole === "enduser" && record.status === "Draft"
														? target => openEditModal(target as unknown as PrRecord)
														: undefined
												}
												onDelete={
													accessRole === "enduser" && record.status === "Draft"
														? target => {
																void deleteRecord(target.prNo)
															}
														: undefined
												}
												customActions={[
													...(record.status === "Draft" && accessRole === "enduser"
														? [
																{
																	label: "Submit",
																	onClick: (target: PrRecord) => {
																		void updateStatus(target.prNo, "Submitted")
																	},
																},
															]
														: []),
													...(record.status === "Submitted" && accessRole === "supply"
														? [
																{
																	label: "Approve",
																	onClick: (target: PrRecord) => {
																		openApproveModal(target.prNo)
																	},
																},
															]
														: []),
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No purchase requests found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>
					<ModulePagination
						page={page}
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

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Purchase Request"
				description="Left is form input, right is live document preview."
				createLabel="Create Purchase Request"
				onReset={resetCreateForm}
				error={formError}
				loading={createMutation.isPending}
				onCreate={async () => {
					const ok = await createPurchaseRequest()
					if (ok) setIsCreateOpen(false)
				}}
				form={
					<Tabs value={activeTab} onValueChange={setActiveTab}>
						<TabsList className="grid w-full grid-cols-2">
							<TabsTrigger value="basic">Basic Info</TabsTrigger>
							<TabsTrigger value="items">Items</TabsTrigger>
						</TabsList>

						<TabsContent value="basic" className="mt-4 space-y-3">
							<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
								<p className="text-muted-foreground text-xs font-medium">PR Number</p>
								<p className="text-sm text-slate-600 italic dark:text-slate-300">
									Auto-generated on save
								</p>
							</div>
							<div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/40">
								<label className="text-muted-foreground block text-xs font-medium">
									Released APP Budget *
								</label>
								<select
									value={selectedBudgetKey}
									onChange={event => {
										const option =
											eligibleBudgetOptions.find(
												candidate => candidate.key === event.target.value
											) ?? null
										applyBudgetOption(option)
									}}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Select released APP budget</option>
									{eligibleBudgetOptions.map(option => (
										<option key={option.key} value={option.key}>
											{option.department} - {option.projectTitle} ({option.appNo})
										</option>
									))}
								</select>
								{selectedBudgetOption ? (
									<div className="grid gap-2 text-xs md:grid-cols-2">
										<p>
											<span className="font-semibold">PPMP:</span>{" "}
											{selectedBudgetOption.ppmpNo ?? "—"}
										</p>
										<p>
											<span className="font-semibold">APP:</span> {selectedBudgetOption.appNo}
										</p>
										<p>
											<span className="font-semibold">Budget Allocation:</span>{" "}
											{selectedBudgetOption.allocationReferenceNo}
										</p>
										<p>
											<span className="font-semibold">Fund Release:</span>{" "}
											{selectedBudgetOption.fundReleaseReferenceNo}
										</p>
										<p>
											<span className="font-semibold">Released:</span>{" "}
											{formatCurrency(selectedBudgetOption.releasedBudgetAmount)}
										</p>
										<p>
											<span className="font-semibold">Remaining:</span>{" "}
											{formatCurrency(selectedBudgetOption.remainingAmount)}
										</p>
									</div>
								) : (
									<p className="text-muted-foreground text-xs">
										Only consolidated PPMP entries that already sit on an approved APP with a
										released budget can create PRs.
									</p>
								)}
							</div>

							<input
								value={basicForm.projectTitle}
								onChange={event =>
									setBasicForm(prev => ({ ...prev, projectTitle: event.target.value }))
								}
								placeholder="Project Title *"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
							<textarea
								value={basicForm.purpose}
								onChange={event => setBasicForm(prev => ({ ...prev, purpose: event.target.value }))}
								placeholder="Purpose *"
								className="w-full rounded-md border px-3 py-2 text-sm"
								rows={3}
							/>
							<input
								value={basicForm.entityName}
								onChange={event =>
									setBasicForm(prev => ({ ...prev, entityName: event.target.value }))
								}
								placeholder="Entity Name *"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
							<select
								value={basicForm.fundCluster}
								onChange={event =>
									setBasicForm(prev => ({ ...prev, fundCluster: event.target.value }))
								}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								<option value="">Select fund cluster (required)</option>
								<option>Regular Agency Fund</option>
								<option>Trust Fund</option>
								<option>Special Account</option>
							</select>
							<div className="grid gap-2 md:grid-cols-2">
								<select
									value={basicForm.fundSource}
									onChange={event =>
										setBasicForm(prev => ({ ...prev, fundSource: event.target.value }))
									}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Select fund source (required)</option>
									<option>MOOE</option>
									<option>Capital Outlay</option>
								</select>
								<select
									value={basicForm.fundType}
									onChange={event =>
										setBasicForm(prev => ({ ...prev, fundType: event.target.value }))
									}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Select fund type (required)</option>
									<option>General Fund</option>
									<option>Special Purpose Fund</option>
								</select>
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input
									value={basicForm.officeSection}
									onChange={event =>
										setBasicForm(prev => ({ ...prev, officeSection: event.target.value }))
									}
									placeholder="Office/Section *"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={basicForm.responsibilityCenterCode}
									onChange={event =>
										setBasicForm(prev => ({
											...prev,
											responsibilityCenterCode: event.target.value,
										}))
									}
									placeholder="Responsibility Center Code"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input
									value={basicForm.requestedBy}
									readOnly
									placeholder="Requested By (auto)"
									className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={basicForm.designation}
									readOnly
									placeholder="Designation (auto)"
									className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<input
								value={basicForm.approvedBy}
								readOnly
								placeholder="Approved By (set on Supply approval)"
								className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
							/>
						</TabsContent>

						<TabsContent value="items" className="mt-4 space-y-3">
							<div className="overflow-x-auto rounded-md border">
								<table className="min-w-full border-collapse text-xs">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="border p-2 text-left">Stock/Property No.</th>
											<th className="border p-2 text-left">Unit</th>
											<th className="border p-2 text-left">Description</th>
											<th className="border p-2 text-right">Qty</th>
											<th className="border p-2 text-right">Unit Cost</th>
											<th className="border p-2 text-right">Total</th>
											<th className="border p-2 text-left">Action</th>
										</tr>
									</thead>
									<tbody>
										{items.map(item => (
											<tr key={item.id}>
												<td className="border p-2">{item.stockNo}</td>
												<td className="border p-2">{item.unit}</td>
												<td className="border p-2">{item.description}</td>
												<td className="border p-2 text-right">{item.quantity}</td>
												<td className="border p-2 text-right">
													{formatCurrency(Number(item.unitCost))}
												</td>
												<td className="border p-2 text-right">
													{formatCurrency(Number(item.quantity) * Number(item.unitCost))}
												</td>
												<td className="border p-2">
													<button
														onClick={() => removeItem(item.id)}
														className="rounded border px-2 py-1 text-xs"
													>
														Remove
													</button>
												</td>
											</tr>
										))}
										{items.length === 0 && (
											<tr>
												<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
													No items added yet.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>

							<div className="flex items-center gap-2">
								<label className="flex cursor-pointer items-center gap-2 text-sm">
									<input
										type="checkbox"
										checked={itemDraft.useManualEntry}
										onChange={e =>
											setItemDraft(prev => ({
												...prev,
												useManualEntry: e.target.checked,
												itemId: "",
											}))
										}
										className="h-4 w-4"
									/>
									<span className="text-muted-foreground font-medium">
										Manual Entry (Skip Catalog)
									</span>
								</label>
							</div>

							{!itemDraft.useManualEntry ? (
								<div className="grid gap-2 md:grid-cols-3">
									<select
										value={itemDraft.itemId}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, itemId: event.target.value }))
										}
										className="rounded-md border px-3 py-2 text-sm md:col-span-2"
									>
										<option value="">
											{catalogItems.length === 0
												? "No items in catalog — use Manual Entry"
												: "— Select Item from Catalog —"}
										</option>
										{catalogItems.map(item => (
											<option key={item.id} value={item.id}>
												{item.stockNo} — {item.description} ({item.unit})
											</option>
										))}
									</select>
									<input
										type="number"
										min={1}
										value={itemDraft.quantity}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, quantity: event.target.value }))
										}
										placeholder="Qty"
										className="rounded-md border px-3 py-2 text-sm"
									/>
								</div>
							) : (
								<div className="grid gap-2 md:grid-cols-5">
									<input
										value={itemDraft.stockNo}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, stockNo: event.target.value }))
										}
										placeholder="Stock/Property No."
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										value={itemDraft.unit}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, unit: event.target.value }))
										}
										placeholder="Unit"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										value={itemDraft.description}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, description: event.target.value }))
										}
										placeholder="Description *"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										type="number"
										min={1}
										value={itemDraft.quantity}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, quantity: event.target.value }))
										}
										placeholder="Qty"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										type="number"
										min={0}
										value={itemDraft.unitCost}
										onChange={event =>
											setItemDraft(prev => ({ ...prev, unitCost: event.target.value }))
										}
										placeholder="Unit Cost"
										className="rounded-md border px-3 py-2 text-sm"
									/>
								</div>
							)}
							<button
								onClick={addItem}
								className="bg-primary rounded-md px-3 py-2 text-sm text-white"
							>
								Add Item
							</button>
						</TabsContent>
					</Tabs>
				}
				preview={
					<div className="bg-background rounded-md border p-6">
						<h4 className="mb-4 text-center text-4xl font-semibold tracking-wide">
							PURCHASE REQUEST
						</h4>
						<div className="mb-2 grid grid-cols-2 gap-2 text-xs">
							<p>Entity Name: {basicForm.entityName || "-"}</p>
							<p>Fund Cluster: {basicForm.fundCluster || "-"}</p>
						</div>
						<table className="mb-3 min-w-full border-collapse text-xs">
							<tbody>
								<tr>
									<td className="border p-2">Office/Section: {basicForm.officeSection || "-"}</td>
									<td className="border p-2">PR No.: Auto-generated</td>
									<td className="border p-2">Date: {new Date().toLocaleDateString("en-PH")}</td>
								</tr>
								<tr>
									<td className="border p-2" colSpan={2}>
										Responsibility Center Code: {basicForm.responsibilityCenterCode || "-"}
									</td>
									<td className="border p-2">Fund Type: {basicForm.fundType || "-"}</td>
								</tr>
								{selectedBudgetOption ? (
									<tr>
										<td className="border p-2" colSpan={3}>
											APP: {selectedBudgetOption.appNo} | PPMP: {selectedBudgetOption.ppmpNo ?? "-"}{" "}
											| Allocation: {selectedBudgetOption.allocationReferenceNo} | Release:{" "}
											{selectedBudgetOption.fundReleaseReferenceNo}
										</td>
									</tr>
								) : null}
							</tbody>
						</table>

						<table className="mb-3 min-w-full border-collapse text-xs">
							<thead>
								<tr>
									<th className="border p-2">Stock/Property No.</th>
									<th className="border p-2">Unit</th>
									<th className="border p-2">Item Description</th>
									<th className="border p-2">Quantity</th>
									<th className="border p-2">Unit Cost</th>
									<th className="border p-2">Total Cost</th>
								</tr>
							</thead>
							<tbody>
								{items.map(item => (
									<tr key={`preview-${item.id}`}>
										<td className="border p-2">{item.stockNo}</td>
										<td className="border p-2">{item.unit}</td>
										<td className="border p-2">{item.description}</td>
										<td className="border p-2 text-right">{item.quantity}</td>
										<td className="border p-2 text-right">
											{formatCurrency(Number(item.unitCost))}
										</td>
										<td className="border p-2 text-right">
											{formatCurrency(Number(item.quantity) * Number(item.unitCost))}
										</td>
									</tr>
								))}
								<tr>
									<td className="border p-2 text-right font-semibold" colSpan={5}>
										TOTAL
									</td>
									<td className="border p-2 text-right font-semibold">
										{formatCurrency(totalCost)}
									</td>
								</tr>
							</tbody>
						</table>

						<p className="mb-1 text-xs">Purpose: {basicForm.purpose || "-"}</p>
						<p className="mb-3 text-xs">Project Title: {basicForm.projectTitle || "-"}</p>

						<table className="min-w-full border-collapse text-xs">
							<tbody>
								<tr>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Signature:</p>
										<p className="mt-3">Printed Name:</p>
										<p>Designation:</p>
									</td>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Requested by:</p>
										<p className="mt-2 font-semibold">{basicForm.requestedBy || "END USER"}</p>
										<p>{basicForm.designation || "Admin Aide II"}</p>
									</td>
									<td className="border p-2" style={{ width: "33%" }}>
										<p>Approved by:</p>
										<p className="mt-2 font-semibold">{basicForm.approvedBy || "-"}</p>
									</td>
								</tr>
							</tbody>
						</table>
					</div>
				}
			/>
			<PrViewModal record={viewRecord} open={isViewOpen} onOpenChange={setIsViewOpen} />
			<Dialog
				open={Boolean(approveTargetPrNo)}
				onOpenChange={open => {
					if (!open) {
						setApproveTargetPrNo(null)
						setApproveConfirmWord("")
						setApproveError(null)
					}
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Confirm Purchase Request Approval</DialogTitle>
						<DialogDescription>
							You are approving PR <span className="font-medium">{approveTargetPrNo ?? "-"}</span>.
							Type <span className="font-semibold">Confirm</span> to continue.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-2">
						<input
							value={approveConfirmWord}
							onChange={event => {
								setApproveConfirmWord(event.target.value)
								if (approveError) setApproveError(null)
							}}
							placeholder='Type "Confirm"'
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						{approveError ? (
							<p className="text-sm text-rose-600 dark:text-rose-400">{approveError}</p>
						) : null}
					</div>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setApproveTargetPrNo(null)
								setApproveConfirmWord("")
								setApproveError(null)
							}}
						>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={() => {
								void confirmApprovePurchaseRequest()
							}}
						>
							Approve
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit Purchase Request"
				description="Left is form input, right is live document preview."
				createLabel="Save Changes"
				onReset={() => {
					setEditBasicForm({ ...EMPTY_BASIC_FORM })
					setEditItems([])
					setEditItemDraft({
						useManualEntry: false,
						itemId: "",
						stockNo: "",
						unit: "",
						description: "",
						quantity: "1",
						unitCost: "0",
					})
					setEditActiveTab("basic")
					setEditError(null)
				}}
				error={editError}
				loading={updateMutation.isPending}
				onCreate={async () => {
					await saveEditedPr()
				}}
				form={
					<Tabs value={editActiveTab} onValueChange={setEditActiveTab}>
						<TabsList className="grid w-full grid-cols-2">
							<TabsTrigger value="basic">Basic Info</TabsTrigger>
							<TabsTrigger value="items">Items</TabsTrigger>
						</TabsList>

						<TabsContent value="basic" className="mt-4 space-y-3">
							<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
								<p className="text-muted-foreground text-xs font-medium">PR Number</p>
								<p className="text-sm font-semibold">{editRecordId ?? ""}</p>
							</div>

							<input
								value={editBasicForm.projectTitle}
								onChange={event =>
									setEditBasicForm(prev => ({ ...prev, projectTitle: event.target.value }))
								}
								placeholder="Project Title *"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
							<textarea
								value={editBasicForm.purpose}
								onChange={event =>
									setEditBasicForm(prev => ({ ...prev, purpose: event.target.value }))
								}
								placeholder="Purpose *"
								className="w-full rounded-md border px-3 py-2 text-sm"
								rows={3}
							/>
							<input
								value={editBasicForm.entityName}
								onChange={event =>
									setEditBasicForm(prev => ({ ...prev, entityName: event.target.value }))
								}
								placeholder="Entity Name *"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
							<select
								value={editBasicForm.fundCluster}
								onChange={event =>
									setEditBasicForm(prev => ({ ...prev, fundCluster: event.target.value }))
								}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								<option value="">Select fund cluster (required)</option>
								<option>Regular Agency Fund</option>
								<option>Trust Fund</option>
								<option>Special Account</option>
							</select>
							<div className="grid gap-2 md:grid-cols-2">
								<select
									value={editBasicForm.fundSource}
									onChange={event =>
										setEditBasicForm(prev => ({ ...prev, fundSource: event.target.value }))
									}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Select fund source (required)</option>
									<option>MOOE</option>
									<option>Capital Outlay</option>
								</select>
								<select
									value={editBasicForm.fundType}
									onChange={event =>
										setEditBasicForm(prev => ({ ...prev, fundType: event.target.value }))
									}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Select fund type (required)</option>
									<option>General Fund</option>
									<option>Special Purpose Fund</option>
								</select>
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input
									value={editBasicForm.officeSection}
									onChange={event =>
										setEditBasicForm(prev => ({ ...prev, officeSection: event.target.value }))
									}
									placeholder="Office/Section *"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={editBasicForm.responsibilityCenterCode}
									onChange={event =>
										setEditBasicForm(prev => ({
											...prev,
											responsibilityCenterCode: event.target.value,
										}))
									}
									placeholder="Responsibility Center Code"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<div className="grid gap-2 md:grid-cols-2">
								<input
									value={editBasicForm.requestedBy}
									readOnly
									placeholder="Requested By (auto)"
									className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={editBasicForm.designation}
									readOnly
									placeholder="Designation (auto)"
									className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<input
								value={editBasicForm.approvedBy}
								readOnly
								placeholder="Approved By (set on Supply approval)"
								className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
							/>
						</TabsContent>

						<TabsContent value="items" className="mt-4 space-y-3">
							<div className="overflow-x-auto rounded-md border">
								<table className="min-w-full border-collapse text-xs">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="border p-2 text-left">Stock/Property No.</th>
											<th className="border p-2 text-left">Unit</th>
											<th className="border p-2 text-left">Description</th>
											<th className="border p-2 text-right">Qty</th>
											<th className="border p-2 text-right">Unit Cost</th>
											<th className="border p-2 text-right">Total</th>
											<th className="border p-2 text-left">Action</th>
										</tr>
									</thead>
									<tbody>
										{editItems.map(item => (
											<tr key={item.id}>
												<td className="border p-2">{item.stockNo}</td>
												<td className="border p-2">{item.unit}</td>
												<td className="border p-2">{item.description}</td>
												<td className="border p-2 text-right">{item.quantity}</td>
												<td className="border p-2 text-right">
													{formatCurrency(Number(item.unitCost))}
												</td>
												<td className="border p-2 text-right">
													{formatCurrency(Number(item.quantity) * Number(item.unitCost))}
												</td>
												<td className="border p-2">
													<button
														onClick={() => setEditItems(prev => prev.filter(i => i.id !== item.id))}
														className="rounded border px-2 py-1 text-xs"
													>
														Remove
													</button>
												</td>
											</tr>
										))}
										{editItems.length === 0 && (
											<tr>
												<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
													No items added yet.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>

							<div className="flex items-center gap-2">
								<label className="flex cursor-pointer items-center gap-2 text-sm">
									<input
										type="checkbox"
										checked={editItemDraft.useManualEntry}
										onChange={e =>
											setEditItemDraft(prev => ({
												...prev,
												useManualEntry: e.target.checked,
												itemId: "",
											}))
										}
										className="h-4 w-4"
									/>
									<span className="text-muted-foreground font-medium">
										Manual Entry (Skip Catalog)
									</span>
								</label>
							</div>

							{!editItemDraft.useManualEntry ? (
								<div className="grid gap-2 md:grid-cols-3">
									<select
										value={editItemDraft.itemId}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, itemId: event.target.value }))
										}
										className="rounded-md border px-3 py-2 text-sm md:col-span-2"
									>
										<option value="">
											{catalogItems.length === 0
												? "No items in catalog — use Manual Entry"
												: "— Select Item from Catalog —"}
										</option>
										{catalogItems.map(item => (
											<option key={item.id} value={item.id}>
												{item.stockNo} — {item.description} ({item.unit})
											</option>
										))}
									</select>
									<input
										type="number"
										min={1}
										value={editItemDraft.quantity}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, quantity: event.target.value }))
										}
										placeholder="Qty"
										className="rounded-md border px-3 py-2 text-sm"
									/>
								</div>
							) : (
								<div className="grid gap-2 md:grid-cols-5">
									<input
										value={editItemDraft.stockNo}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, stockNo: event.target.value }))
										}
										placeholder="Stock/Property No."
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										value={editItemDraft.unit}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, unit: event.target.value }))
										}
										placeholder="Unit"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										value={editItemDraft.description}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, description: event.target.value }))
										}
										placeholder="Description *"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										type="number"
										min={1}
										value={editItemDraft.quantity}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, quantity: event.target.value }))
										}
										placeholder="Qty"
										className="rounded-md border px-3 py-2 text-sm"
									/>
									<input
										type="number"
										min={0}
										value={editItemDraft.unitCost}
										onChange={event =>
											setEditItemDraft(prev => ({ ...prev, unitCost: event.target.value }))
										}
										placeholder="Unit Cost"
										className="rounded-md border px-3 py-2 text-sm"
									/>
								</div>
							)}
							<button
								onClick={addEditItem}
								className="bg-primary rounded-md px-3 py-2 text-sm text-white"
							>
								Add Item
							</button>
						</TabsContent>
					</Tabs>
				}
				preview={
					<PrDocumentPreview
						record={{
							id: editRecordId ?? "",
							prNo: editRecordId ?? "",
							...editBasicForm,
							items: editItems,
							status: "Draft",
							createdAt: new Date().toISOString(),
						}}
					/>
				}
			/>
		</PsmsModulePage>
	)
}
