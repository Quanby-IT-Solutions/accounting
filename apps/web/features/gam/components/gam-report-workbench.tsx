"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { IcsPreview } from "@/features/gam/components/ics-preview"
import { IirupPreview } from "@/features/gam/components/iirup-preview"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import { ParPreview } from "@/features/gam/components/par-preview"
import { PPELCPreview } from "@/features/gam/components/ppelc-preview"
import { PropertyCardPreview } from "@/features/gam/components/property-card-preview"
import { PtrPreview } from "@/features/gam/components/ptr-preview"
import { RISForm } from "@/features/gam/components/ris-form"
import { RISPreview } from "@/features/gam/components/ris-preview"
import { RlsddpPreview } from "@/features/gam/components/rlsddp-preview"
import { SplcEntryForm } from "@/features/gam/components/splc-entry-form"
import { SplcPreview } from "@/features/gam/components/splc-preview"
import { StockCardPreview } from "@/features/gam/components/stock-card-preview"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	getInitialTableRowsForReport,
	useSplcEntryEditor,
} from "@/features/gam/splc-reports/use-splc-entry-editor"
import {
	linkReportToIssuedRows,
	type IssuedReportCode,
	type IssuedWorkflow,
} from "@/features/gam/workflows/issued-item-workflow"

export type GamFieldType = "text" | "number" | "date" | "textarea" | "select"

export type GamNumberType = "int" | "float"

export type GamField = {
	id: string
	label: string
	type: GamFieldType
	required?: boolean
	placeholder?: string
	options?: string[]
	numberType?: GamNumberType
}

export type GamTableField = {
	id: string
	label: string
	type: GamFieldType
	required?: boolean
	placeholder?: string
	options?: string[]
	numberType?: GamNumberType
	readonly?: boolean
}

export type GamStatus = "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"

export type GamInitialRow = {
	values: Record<string, string>
	tableRows?: Record<string, string>[]
	status?: GamStatus
	note?: string
}

export type GamRow = {
	id: string
	values: Record<string, string>
	tableRows?: Record<string, string>[]
	status: GamStatus
	note?: string
	updatedAt: string
	updatedBy: string
}

type ExportLog = {
	id: string
	format: "PDF" | "XLSX"
	edAt: string
	filter: string
}

type IssuedItemRow = {
	id: string
	category: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	workflow?: Partial<IssuedWorkflow> | null
}

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

export type GamReportWorkbenchProps = {
	title: string
	description: string
	reportCode: string
	moduleKey?: string
	regulatoryBasis: string
	story: string
	acceptanceChecks: string[]
	fields: GamField[]
	tableFields?: GamTableField[]
	initialRows?: GamInitialRow[]
	rows?: GamRow[]
	isLoading?: boolean
	onCreate?: (data: {
		values: Record<string, string>
		tableRows?: Record<string, string>[]
		status?: GamStatus
	}) => Promise<boolean | string> | boolean | string
	onUpdate?: (
		id: string,
		data: {
			values: Record<string, string>
			tableRows?: Record<string, string>[]
			status?: GamStatus
		}
	) => Promise<boolean | string> | boolean | string
	onDelete?: (id: string) => Promise<void> | void
	onStatusChange?: (id: string, status: GamStatus, note?: string) => Promise<void> | void
	onExport?: (
		format: "PDF" | "XLSX",
		row: GamRow,
		fields: GamField[],
		tableFields?: GamTableField[]
	) => Promise<void> | void
	onGenerateId?: (index: number) => string
	onFieldChange?: (context: {
		fieldId: string
		value: string
		form: Record<string, string>
		tableRows: Record<string, string>[]
	}) =>
		| Partial<Record<string, string>>
		| {
				formPatch?: Partial<Record<string, string>>
				tableRows?: Record<string, string>[]
		  }
		| void
	renderPreview?: (context: {
		form: Record<string, string>
		tableRows: Record<string, string>[]
		reportCode: string
		editingRowId: string | null
		rowCount: number
	}) => ReactNode
}

function buildRecordId(reportCode: string, index: number) {
	return `${reportCode}-2026-${String(index).padStart(4, "0")}`
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function resolveIssuedReportCode(reportCode: string): IssuedReportCode | null {
	const code = reportCode.toUpperCase()
	if (
		code === "RPCI" ||
		code === "WMR" ||
		code === "RRSP" ||
		code === "ITR" ||
		code === "RLSDDSP" ||
		code === "PTR" ||
		code === "RLSDDP" ||
		code === "RPCSP" ||
		code === "RPCPPE" ||
		code === "IIRUSP" ||
		code === "IIRUP"
	) {
		return code
	}
	return null
}

function resolveReportNoField(reportCode: IssuedReportCode): string | null {
	if (reportCode === "WMR") return "wmrNo"
	if (reportCode === "RRSP") return "rrspNo"
	if (reportCode === "ITR") return "itrNo"
	if (reportCode === "RLSDDSP") return "rlsddspNo"
	if (reportCode === "PTR") return "ptrNo"
	if (reportCode === "RLSDDP") return "rlsddpNo"
	if (reportCode === "RPCI") return "rpciNo"
	if (reportCode === "RPCSP") return "rpcspNo"
	if (reportCode === "RPCPPE") return "rpcppeNo"
	if (reportCode === "IIRUSP") return "iiruspNo"
	if (reportCode === "IIRUP") return "iirupNo"
	return null
}

function buildInitialForm(fields: GamField[]) {
	return fields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
			if (field.placeholder) {
				acc[field.id] = ""
				return acc
			}
			const firstOption = field.options[0]
			acc[field.id] = firstOption ?? ""
			return acc
		}
		acc[field.id] = ""
		return acc
	}, {})
}

function buildInitialRows(reportCode: string, initialRows: GamInitialRow[] = []): GamRow[] {
	return initialRows.map((row, index) => ({
		id: buildRecordId(reportCode, index + 1),
		values: row.values ?? {},
		tableRows: row.tableRows ?? [],
		status: row.status ?? "Draft",
		note: row.note,
		updatedAt: new Date(Date.now() - index * 1000 * 60 * 30).toISOString(),
		updatedBy: "reports.user",
	}))
}

function getRowValues(row: Partial<GamRow> | null | undefined): Record<string, string> {
	if (!row || typeof row !== "object" || !row.values || typeof row.values !== "object") {
		return {}
	}
	return row.values
}

function getTableRowValues(row: Partial<GamRow> | null | undefined): Record<string, string>[] {
	if (!row || typeof row !== "object") return []
	if (row.tableRows && Array.isArray(row.tableRows)) {
		return row.tableRows
	}
	const candidate = (row as { items?: unknown }).items
	if (!Array.isArray(candidate)) return []
	return candidate
		.filter(
			(item): item is Record<string, unknown> =>
				Boolean(item) && typeof item === "object" && !Array.isArray(item)
		)
		.map(item =>
			Object.entries(item).reduce<Record<string, string>>((acc, [key, value]) => {
				if (value === null || value === undefined) {
					acc[key] = ""
					return acc
				}
				acc[key] = typeof value === "string" ? value : String(value)
				return acc
			}, {})
		)
}

function normalizeGamStatus(value: unknown): GamStatus {
	if (value === "Submitted") return "Submitted"
	if (value === "Approved") return "Approved"
	if (value === "Closed") return "Closed"
	if (value === "Returned") return "Returned"
	if (value === "Cancelled") return "Cancelled"
	return "Draft"
}

function normalizeGamRow(
	row: Partial<GamRow> | null | undefined,
	index: number,
	reportCode: string
): GamRow {
	const safeId =
		typeof row?.id === "string" && row.id.trim().length > 0
			? row.id
			: buildRecordId(reportCode, index + 1)
	const safeUpdatedAt =
		typeof row?.updatedAt === "string" && row.updatedAt.trim().length > 0
			? row.updatedAt
			: new Date().toISOString()
	const safeUpdatedBy =
		typeof row?.updatedBy === "string" && row.updatedBy.trim().length > 0
			? row.updatedBy
			: "reports.user"

	return {
		id: safeId,
		values: getRowValues(row),
		tableRows: getTableRowValues(row),
		status: normalizeGamStatus(row?.status),
		note: typeof row?.note === "string" ? row.note : undefined,
		updatedAt: safeUpdatedAt,
		updatedBy: safeUpdatedBy,
	}
}

function buildInitialTableRow(tableFields: GamTableField[]) {
	return tableFields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
			if (field.placeholder) {
				acc[field.id] = ""
				return acc
			}
			const firstOption = field.options[0]
			acc[field.id] = firstOption ?? ""
			return acc
		}
		acc[field.id] = ""
		return acc
	}, {})
}

function resolveLaunchIntent(
	searchParams: { get: (key: string) => string | null; toString: () => string },
	reportCode: string,
	fields: GamField[],
	tableFields: GamTableField[]
) {
	if (searchParams.get("openCreate") !== "1") return null
	const targetReport = (searchParams.get("report") ?? "").trim().toUpperCase()
	if (targetReport && targetReport !== reportCode.toUpperCase()) return null

	const launchId = (searchParams.get("launchId") ?? searchParams.toString()).trim()
	const formPatch: Record<string, string> = {}
	const tableRowPatch: Record<string, string> = {}

	for (const field of fields) {
		const namespacedValue = searchParams.get(`f_${field.id}`)
		if (namespacedValue !== null) {
			formPatch[field.id] = namespacedValue
			continue
		}
		const directValue = searchParams.get(field.id)
		if (directValue !== null) {
			formPatch[field.id] = directValue
		}
	}

	for (const field of tableFields) {
		const rowValue = searchParams.get(`t0_${field.id}`)
		if (rowValue !== null) {
			tableRowPatch[field.id] = rowValue
			continue
		}
		const directValue = searchParams.get(`t_${field.id}`)
		if (directValue !== null) {
			tableRowPatch[field.id] = directValue
		}
	}

	return {
		launchId,
		formPatch,
		tableRowPatch,
	}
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

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return fallback
}

function statusClassName(status: GamStatus) {
	if (status === "Approved")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Submitted")
		return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "Closed")
		return "bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300"
	if (status === "Returned")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (status === "Cancelled")
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function getFieldById(fields: GamField[], id: string): GamField | undefined {
	return fields.find(f => f.id === id)
}

function getTableFieldById(fields: GamTableField[], id: string): GamTableField | undefined {
	return fields.find(f => f.id === id)
}

function formatFieldValue(
	value: string,
	fieldType: GamFieldType | undefined,
	numberType: GamNumberType | undefined
): string {
	if (!value || value.trim() === "") return "-"

	if (fieldType === "number") {
		const num = Number(value)
		if (Number.isNaN(num)) return value

		if (numberType === "int") {
			return Number.isInteger(num) ? num.toString() : Math.round(num).toString()
		}
		return num.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	}

	if (fieldType === "date") {
		try {
			return new Date(value).toLocaleDateString("en-PH")
		} catch {
			return value
		}
	}

	return value
}

function getIirupFieldSections(fields: GamField[]) {
	const sectionOrder = [
		{
			label: "General Information",
			fieldIds: [
				"asAt",
				"entityName",
				"fundCluster",
				"nameOfAccountableOfficer",
				"designation",
				"station",
			],
		},
		{
			label: "INVENTORY",
			fieldIds: [
				"inventory",
				"dateAcquired",
				"particularsArticles",
				"propertyNo",
				"qty",
				"unitCost",
				"totalCost",
				"accumulatedDepreciation",
				"carryingAmount",
				"remarks",
			],
		},
		{
			label: "INSPECTION and DISPOSAL",
			fieldIds: ["appraisedValue"],
		},
		{
			label: "DISPOSAL",
			fieldIds: ["disposal", "sale", "transfer", "destruction", "othersSpecify", "total"],
		},
		{
			label: "RECORD OF SALES",
			fieldIds: ["recordOfSalesOrNo", "recordOfSalesAmount"],
		},
		{
			label: "Signatories",
			fieldIds: [
				"accountableOfficerSignatory",
				"authorizedOfficialSignatory",
				"accountableOfficerDesignationFooter",
				"authorizedOfficialDesignation",
				"inspectionOfficerSignatory",
				"witnessSignatory",
				"witnessDispositionDay",
				"witnessDispositionMonth",
			],
		},
	]

	return sectionOrder
		.map(section => ({
			label: section.label,
			fields: section.fieldIds
				.map(id => fields.find(field => field.id === id))
				.filter((field): field is GamField => Boolean(field)),
		}))
		.filter(section => section.fields.length > 0)
}

function resolveSchemaMetadata(reportCode: string, moduleKey: string, fields: GamField[]) {
	const map: Record<
		string,
		{ table: string; columns: string[]; tables?: Array<{ name: string; columns: string[] }> }
	> = {
		PR: {
			table: "purchase_requests",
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
			tables: [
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
			],
		},
		PAR: {
			table: "property_acknowledgement_receipts",
			columns: [
				"id",
				"parNo",
				"purchaseRequestRef",
				"pickingStrategy",
				"entityName",
				"fundCluster",
				"propertyNo",
				"description",
				"quantity",
				"unit",
				"dateApproved",
				"amount",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "property_acknowledgement_receipts",
					columns: [
						"id",
						"parNo",
						"purchaseRequestRef",
						"pickingStrategy",
						"entityName",
						"fundCluster",
						"propertyNo",
						"description",
						"quantity",
						"unit",
						"dateApproved",
						"amount",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "property_acknowledgement_receipt_items",
					columns: [
						"id",
						"parId",
						"lineNo",
						"quantity",
						"unit",
						"description",
						"propertyNumber",
						"dateApproved",
						"amount",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		ICS: {
			table: "inventory_custodian_slips",
			columns: [
				"id",
				"icsNo",
				"purchaseRequestRef",
				"pickingStrategy",
				"entityName",
				"fundCluster",
				"quantity",
				"unit",
				"amount",
				"unitCost",
				"totalCost",
				"description",
				"inventoryItemNo",
				"estimatedUsefulLife",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
		},
		PC: {
			table: "property_cards",
			columns: [
				"id",
				"propertyCardNo",
				"propertyNo",
				"description",
				"custodian",
				"location",
				"actionType",
				"referenceDoc",
				"actionDate",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "property_cards",
					columns: [
						"id",
						"propertyCardNo",
						"propertyNo",
						"description",
						"custodian",
						"location",
						"actionType",
						"referenceDoc",
						"actionDate",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "property_card_entries",
					columns: [
						"id",
						"propertyCardId",
						"lineNo",
						"entryDate",
						"referenceParNo",
						"receiptQty",
						"issueTransferDisposalQty",
						"issueTransferDisposalOfficeOfficer",
						"balanceQty",
						"amount",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		IIRUP: {
			table: "iirup_reports",
			columns: [
				"id",
				"iirupNo",
				"asAt",
				"entityName",
				"fundCluster",
				"nameOfAccountableOfficer",
				"designation",
				"station",
				"disposal",
				"sale",
				"transfer",
				"destruction",
				"othersSpecify",
				"total",
				"appraisedValue",
				"recordOfSalesOrNo",
				"recordOfSalesAmount",
				"accountableOfficerSignatory",
				"authorizedOfficialSignatory",
				"accountableOfficerDesignationFooter",
				"authorizedOfficialDesignation",
				"inspectionOfficerSignatory",
				"witnessSignatory",
				"witnessDispositionDay",
				"witnessDispositionMonth",
				"propertyNo",
				"description",
				"condition",
				"recommendedDisposition",
				"inspectionDate",
				"committeeLead",
				"status",
				"createdById",
				"approvedById",
				"createdAt",
				"updatedAt",
				"lineNo",
				"inventory",
				"dateAcquired",
				"particularsArticles",
				"qty",
				"unitCost",
				"totalCost",
				"accumulatedDepreciation",
				"carryingAmount",
				"remarks",
			],
			tables: [
				{
					name: "iirup_reports",
					columns: [
						"id",
						"iirupNo",
						"asAt",
						"entityName",
						"fundCluster",
						"nameOfAccountableOfficer",
						"designation",
						"station",
						"disposal",
						"sale",
						"transfer",
						"destruction",
						"othersSpecify",
						"total",
						"appraisedValue",
						"recordOfSalesOrNo",
						"recordOfSalesAmount",
						"accountableOfficerSignatory",
						"authorizedOfficialSignatory",
						"accountableOfficerDesignationFooter",
						"authorizedOfficialDesignation",
						"inspectionOfficerSignatory",
						"witnessSignatory",
						"witnessDispositionDay",
						"witnessDispositionMonth",
						"propertyNo",
						"description",
						"condition",
						"recommendedDisposition",
						"inspectionDate",
						"committeeLead",
						"status",
						"createdById",
						"approvedById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "iirup_report_items",
					columns: [
						"id",
						"iirupReportId",
						"lineNo",
						"inventory",
						"dateAcquired",
						"particularsArticles",
						"propertyNo",
						"qty",
						"unitCost",
						"totalCost",
						"accumulatedDepreciation",
						"carryingAmount",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		SC: {
			table: "stock_cards",
			columns: [
				"stockCardNo",
				"itemCode",
				"itemName",
				"warehouse",
				"receiptQty",
				"issueQty",
				"balanceQty",
				"referenceDoc",
				"transactionDate",
				"status",
			],
		},
		RIS: {
			table: "requisition_and_issue_slips",
			columns: [
				"risNo",
				"purchaseRequestRef",
				"pickingStrategy",
				"entityName",
				"fundCluster",
				"division",
				"officeName",
				"responsibilityCenterCode",
				"purpose",
				"issueDate",
				"status",
			],
		},
		IAR: {
			table: "inspection_and_acceptance_reports",
			columns: [
				"iarNo",
				"purchaseRequestId",
				"poNo",
				"supplier",
				"deliveryDate",
				"itemName",
				"acceptedQty",
				"rejectedQty",
				"inspectionRemarks",
				"status",
			],
			tables: [
				{
					name: "inspection_and_acceptance_reports",
					columns: [
						"id",
						"iarNo",
						"purchaseRequestId",
						"poNo",
						"supplier",
						"deliveryDate",
						"itemName",
						"acceptedQty",
						"rejectedQty",
						"inspectionRemarks",
						"status",
						"inspectedById",
						"approvedById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "inventory_batches",
					columns: [
						"id",
						"itemId",
						"iarId",
						"batchNo",
						"manufacturingDate",
						"expiryDate",
						"initialQty",
						"availableQty",
						"unitCost",
						"acquisitionDate",
						"accumulatedDepreciation",
						"bookValue",
						"warehouseLocation",
						"status",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		RSMI: {
			table: "report_of_supplies_and_materials_issued",
			columns: [
				"id",
				"rsmiNo",
				"entityName",
				"fundCluster",
				"serialNo",
				"reportDate",
				"period",
				"office",
				"itemCategory",
				"totalIssuedQty",
				"totalIssuedValue",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "report_of_supplies_and_materials_issued",
					columns: [
						"id",
						"rsmiNo",
						"entityName",
						"fundCluster",
						"serialNo",
						"reportDate",
						"period",
						"office",
						"itemCategory",
						"totalIssuedQty",
						"totalIssuedValue",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rsmi_lines",
					columns: [
						"id",
						"rsmiId",
						"lineNo",
						"risNo",
						"responsibilityCenterCode",
						"stockNo",
						"item",
						"unit",
						"quantityIssued",
						"unitCost",
						"amount",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		RLSDDP: {
			table: "rlsddp_reports",
			columns: [
				"id",
				"rlsddpNo",
				"entityName",
				"fundCluster",
				"departmentOffice",
				"accountableOfficer",
				"designation",
				"policeNotified",
				"policeNotifiedDate",
				"rlsddpDate",
				"parNo",
				"parDate",
				"statusOfProperty",
				"propertyNo",
				"propertyName",
				"description",
				"acquisitionCost",
				"circumstance",
				"docNo",
				"pageNo",
				"bookNo",
				"notaryPublic",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
		},
		RPCI: {
			table: "rpci_reports",
			columns: [
				"id",
				"rpciNo",
				"asAtDate",
				"fundCluster",
				"nameOfSchool",
				"schoolIdNo",
				"nameOfAccountableOfficer",
				"officialDesignation",
				"entityName",
				"uacsObjectCode",
				"typeOfInventory",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "rpci_reports",
					columns: [
						"id",
						"rpciNo",
						"asAtDate",
						"fundCluster",
						"nameOfSchool",
						"schoolIdNo",
						"nameOfAccountableOfficer",
						"officialDesignation",
						"entityName",
						"uacsObjectCode",
						"typeOfInventory",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rpci_report_lines",
					columns: [
						"id",
						"rpciReportId",
						"lineNo",
						"article",
						"description",
						"stockNo",
						"unitOfMeasure",
						"balancePerCard",
						"unitValue",
						"onHandPerCount",
						"shortageOverage",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		RPCPPE: {
			table: "rpcppe_reports",
			columns: [
				"id",
				"rpcppeNo",
				"typeOfPropertyPlantEquipment",
				"fundCluster",
				"nameOfAccountableOfficer",
				"officialDesignation",
				"entityName",
				"dateOfAssumption",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "rpcppe_reports",
					columns: [
						"id",
						"rpcppeNo",
						"typeOfPropertyPlantEquipment",
						"fundCluster",
						"nameOfAccountableOfficer",
						"officialDesignation",
						"entityName",
						"dateOfAssumption",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rpcppe_lines",
					columns: [
						"id",
						"rpcppeId",
						"lineNo",
						"article",
						"description",
						"propertyNumber",
						"unitOfMeasure",
						"unitValue",
						"quantityPerPropertyCard",
						"quantityPerPhysicalCount",
						"shortageOverageQuantity",
						"shortageOverageValue",
						"remarks",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
	}
	const normalized = reportCode.toUpperCase()
	const entry = map[normalized]
	if (entry) {
		const formColumns = fields.map(field => field.id)
		const mergedColumns = Array.from(new Set([...entry.columns, ...formColumns]))
		const mergedTables =
			entry.tables && entry.tables.length > 0
				? entry.tables.map((table, index) =>
						index === 0
							? { ...table, columns: Array.from(new Set([...table.columns, ...formColumns])) }
							: table
					)
				: entry.tables

		return { ...entry, columns: mergedColumns, tables: mergedTables }
	}
	return {
		table: `gam_page_collections (moduleKey=${moduleKey})`,
		columns: fields.map(field => field.id),
		tables: undefined,
	}
}

function renderFieldInput(
	field: GamField | GamTableField,
	value: string,
	onChange: (value: string) => void
) {
	const isNumber = field.type === "number"
	const step = isNumber ? (field.numberType === "int" ? "1" : "0.01") : undefined
	const isReadonly = "readonly" in field && field.readonly

	// Special handling for Transfer Type field with radio buttons
	if (field.id === "transferType") {
		const transferTypes = ["Donation", "Reassignment", "Relocate", "Others"]
		return (
			<div className="space-y-2 rounded-md border p-3">
				{transferTypes.map(type => (
					<div key={type} className="flex items-center gap-2">
						<input
							type="radio"
							id={`transferType-${type}`}
							name="transferType"
							value={type}
							checked={value === type}
							onChange={e => onChange(e.target.value)}
							className="h-4 w-4"
						/>
						<label htmlFor={`transferType-${type}`} className="text-sm">
							{type}
						</label>
					</div>
				))}
			</div>
		)
	}

	// Special handling for Others Specify field
	if (field.id === "othersSpecify") {
		return (
			<input
				type="text"
				value={value}
				onChange={event => onChange(event.target.value)}
				className="w-full rounded-md border px-3 py-2 text-sm"
				placeholder="Specify other transfer type..."
			/>
		)
	}

	if (field.type === "textarea") {
		return (
			<textarea
				value={value}
				onChange={event => onChange(event.target.value)}
				className="w-full rounded-md border px-3 py-2 text-sm"
				rows={3}
				placeholder={field.placeholder ?? field.label}
			/>
		)
	}

	if (field.type === "select") {
		return (
			<select
				value={value}
				onChange={event => onChange(event.target.value)}
				className="w-full rounded-md border px-3 py-2 text-sm"
			>
				{field.placeholder && <option value="">{field.placeholder}</option>}
				{(field.options ?? []).map(option => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
			</select>
		)
	}

	return (
		<input
			type={isNumber ? "number" : field.type}
			value={value}
			onChange={event => !isReadonly && onChange(event.target.value)}
			min={isNumber ? 0 : undefined}
			step={step}
			readOnly={isReadonly || undefined}
			className={`w-full rounded-md border px-3 py-2 text-sm${isReadonly ? "bg-muted text-slate-500 dark:text-slate-400" : ""}`}
			placeholder={field.placeholder ?? field.label}
		/>
	)
}

export function GamReportWorkbench({
	title,
	description,
	reportCode,
	moduleKey,
	regulatoryBasis,
	story,
	acceptanceChecks,
	fields,
	tableFields,
	initialRows,
	rows: externalRows,
	isLoading: externalIsLoading,
	onCreate,
	onUpdate,
	onDelete,
	onStatusChange,
	onExport,
	onGenerateId,
	onFieldChange,
	renderPreview,
}: GamReportWorkbenchProps) {
	const searchParams = useSearchParams()
	const handledLaunchRef = useRef<string | null>(null)
	const resolvedTableFields = tableFields ?? []
	const resolvedModuleKey = moduleKey ?? `reports-${reportCode.toLowerCase()}`
	const schemaMetadata = resolveSchemaMetadata(reportCode, resolvedModuleKey, fields)
	const initialRowState = useMemo(
		() => buildInitialRows(reportCode, initialRows),
		[reportCode, initialRows]
	)
	const initialExportLogs = useMemo<ExportLog[]>(() => [], [])

	const useExternalData = externalRows !== undefined && externalRows !== null

	const builtInitialRows = useMemo(
		() => buildInitialRows(reportCode, initialRows),
		[reportCode, initialRows]
	)

	const [localRows, setLocalRows] = useState<GamRow[]>(builtInitialRows)
	const [isInitialLoad, setIsInitialLoad] = useState(true)

	const internalRowsState = useGamCollectionState<GamRow[]>({
		moduleKey: resolvedModuleKey,
		collectionKey: "rows",
		initialValue: builtInitialRows,
	})
	const supplyIssuedRowsState = useGamCollectionState<IssuedItemRow[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const enduserIssuedRowsState = useGamCollectionState<IssuedItemRow[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const notificationsState = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	useEffect(() => {
		if (!internalRowsState.isHydrating) {
			setIsInitialLoad(false)
			if (internalRowsState.value.length > 0) {
				setLocalRows(internalRowsState.value)
			}
		}
	}, [internalRowsState.isHydrating, internalRowsState.value])

	const rows = useMemo<GamRow[]>(() => {
		const sourceRows = (useExternalData ? externalRows : localRows) ?? builtInitialRows
		if (!Array.isArray(sourceRows)) return []
		return sourceRows.map((row, index) => normalizeGamRow(row, index, reportCode))
	}, [useExternalData, externalRows, localRows, builtInitialRows, reportCode])
	const launchIntent = useMemo(
		() => resolveLaunchIntent(searchParams, reportCode, fields, resolvedTableFields),
		[searchParams, reportCode, fields, resolvedTableFields]
	)
	const workflowLaunchContext = useMemo(() => {
		if (searchParams.get("openCreate") !== "1") return null
		const issuedItemId = (searchParams.get("issuedItemId") ?? "").trim()
		if (!issuedItemId) return null
		return {
			issuedItemId,
			flowType: (searchParams.get("flowType") ?? "").trim(),
			actionType: (searchParams.get("actionType") ?? "").trim(),
		}
	}, [searchParams])
	const setRows = useExternalData
		? (((_val: React.SetStateAction<GamRow[]>) => {}) as React.Dispatch<
				React.SetStateAction<GamRow[]>
			>)
		: (val: React.SetStateAction<GamRow[]>) => {
				const newVal = typeof val === "function" ? val(localRows) : val
				setLocalRows(newVal)
				internalRowsState.setValue(newVal)
			}

	function pushWorkflowNotification(
		title: string,
		message: string,
		audience: AppNotification["audience"] = "all"
	) {
		const notification: AppNotification = {
			id: generateNotificationId(),
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		notificationsState.setValue(prev => [notification, ...prev].slice(0, 300))
	}

	const isLoading =
		externalIsLoading ?? (useExternalData ? false : isInitialLoad || internalRowsState.isHydrating)

	const [form, setForm] = useState<Record<string, string>>(() => buildInitialForm(fields))
	const [tableRows, setTableRows] = useState<Record<string, string>[]>(() =>
		getInitialTableRowsForReport(reportCode, tableFields)
	)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingRowId, setEditingRowId] = useState<string | null>(null)
	const [viewMode, setViewMode] = useState(false)
	const [formTab, setFormTab] = useState<"basic" | "details">("basic")
	const {
		isSplcReport,
		activeTableRowIndex,
		entryForm,
		setEntryForm,
		entryFormError,
		resetEntryForm,
		resetSplcEntryEditor,
		addOrUpdateEntryFromForm,
		editEntryFromPreview,
		deleteEntryFromPreview,
	} = useSplcEntryEditor({
		reportCode,
		tableFields,
		tableRows,
		setTableRows,
		onOpenDetailsTab: () => setFormTab("details"),
	})
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<GamStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [actionReason, setActionReason] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	const [isSubmitting, setIsSubmitting] = useState(false)

	const updateFormField = (fieldId: string, value: string) => {
		setForm(prev => {
			const nextForm = { ...prev, [fieldId]: value }
			const patchResult = onFieldChange?.({
				fieldId,
				value,
				form: nextForm,
				tableRows,
			})
			if (!patchResult) return nextForm
			if ("formPatch" in patchResult || "tableRows" in patchResult) {
				const structuredPatch = patchResult as {
					formPatch?: Partial<Record<string, string>>
					tableRows?: Record<string, string>[]
				}
				if (Array.isArray(structuredPatch.tableRows)) {
					setTableRows(structuredPatch.tableRows)
				}
				const patch = structuredPatch.formPatch
				if (!patch) return nextForm
				const sanitizedPatch = Object.fromEntries(
					Object.entries(patch).filter(([, patchValue]) => patchValue !== undefined)
				) as Record<string, string>
				return { ...nextForm, ...sanitizedPatch }
			}
			const sanitizedPatch = Object.fromEntries(
				Object.entries(patchResult).filter(([, patchValue]) => patchValue !== undefined)
			) as Record<string, string>
			return { ...nextForm, ...sanitizedPatch }
		})
	}

	const filteredRows = useMemo(() => {
		return rows.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const detailText = `${row.id} ${Object.values(getRowValues(row)).join(" ")}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || detailText.includes(search.toLowerCase())
			return matchedStatus && matchedSearch
		})
	}, [rows, search, statusFilter])

	const summary = useMemo(() => {
		return {
			total: rows.length,
			draft: rows.filter(row => row.status === "Draft").length,
			submitted: rows.filter(row => row.status === "Submitted").length,
			approved: rows.filter(row => row.status === "Approved").length,
			closed: rows.filter(row => row.status === "Closed").length,
		}
	}, [rows])

	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const paginatedRows = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, page, pageSize])
	useEffect(() => {
		if (page > totalPages) {
			setPage(totalPages)
		}
	}, [page, totalPages])

	function resetForm() {
		setForm(buildInitialForm(fields))
		setTableRows(getInitialTableRowsForReport(reportCode, tableFields))
		setFormTab("basic")
		resetSplcEntryEditor()
		setEditingRowId(null)
		setFormError(null)
	}

	function openCreateModal() {
		setEditingRowId(null)
		setViewMode(false)
		setForm(buildInitialForm(fields))
		setTableRows(getInitialTableRowsForReport(reportCode, tableFields))
		setFormTab("basic")
		resetSplcEntryEditor()
		setFormError(null)
		setActionError(null)
		setActionReason("")
		setIsCreateOpen(true)
	}

	useEffect(() => {
		if (!launchIntent) return
		if (handledLaunchRef.current === launchIntent.launchId) return

		const nextForm = {
			...buildInitialForm(fields),
			...launchIntent.formPatch,
		}
		const baseRows = getInitialTableRowsForReport(reportCode, tableFields)
		const nextTableRows =
			resolvedTableFields.length > 0 && Object.keys(launchIntent.tableRowPatch).length > 0
				? [{ ...buildInitialTableRow(resolvedTableFields), ...launchIntent.tableRowPatch }]
				: baseRows

		setEditingRowId(null)
		setViewMode(false)
		setForm(nextForm)
		setTableRows(nextTableRows)
		setFormTab("basic")
		resetSplcEntryEditor()
		setFormError(null)
		setActionError(null)
		setActionReason("")
		setIsCreateOpen(true)
		handledLaunchRef.current = launchIntent.launchId
	}, [fields, launchIntent, reportCode, resetSplcEntryEditor, resolvedTableFields, tableFields])

	function openEditModal(row: GamRow) {
		setEditingRowId(row.id)
		setViewMode(false)
		setForm({ ...getRowValues(row) })
		const existingTableRows = getTableRowValues(row)
		setTableRows(
			existingTableRows.length > 0
				? existingTableRows
				: getInitialTableRowsForReport(reportCode, tableFields)
		)
		setFormTab("basic")
		resetSplcEntryEditor()
		setFormError(null)
		setActionError(null)
		setActionReason("")
		setIsCreateOpen(true)
	}

	function openViewModal(row: GamRow) {
		setEditingRowId(row.id)
		setViewMode(true)
		setForm({ ...getRowValues(row) })
		const existingTableRows = getTableRowValues(row)
		setTableRows(existingTableRows.length > 0 ? existingTableRows : [])
		setFormTab("basic")
		resetSplcEntryEditor()
		setFormError(null)
		setActionError(null)
		setActionReason("")
		setIsCreateOpen(true)
	}

	async function saveRecord(nextStatus: GamStatus = "Draft") {
		setFormError(null)
		setIsSubmitting(true)
		const loadingId = toast.loading(editingRowId ? "Saving record..." : "Creating record...")
		const isCreateMode = !editingRowId
		let createdRecordId: string | null = null

		for (const field of fields) {
			const currentValue = form[field.id] ?? ""
			if (field.required && currentValue.trim().length === 0) {
				setFormError(`Field "${field.label}" is required.`)
				setIsSubmitting(false)
				toast.dismiss(loadingId)
				toast.error(`Field "${field.label}" is required.`)
				return false
			}

			if (field.type === "number" && currentValue.length > 0) {
				const numeric = Number(currentValue)
				if (!Number.isFinite(numeric) || numeric < 0) {
					setFormError(`Field "${field.label}" must be a valid non-negative number.`)
					setIsSubmitting(false)
					toast.dismiss(loadingId)
					toast.error(`Field "${field.label}" must be a valid non-negative number.`)
					return false
				}
			}
		}

		const data = {
			values: { ...form },
			tableRows: tableFields && tableFields.length > 0 ? tableRows : [],
			status: nextStatus,
		}

		try {
			if (editingRowId) {
				if (onUpdate) {
					const result = await onUpdate(editingRowId, data)
					if (result !== true) {
						const message =
							typeof result === "string" ? result : "Failed to save. Please try again."
						setFormError(message)
						setIsSubmitting(false)
						toast.dismiss(loadingId)
						toast.error(message)
						return false
					}
				} else {
					setRows(prev =>
						prev.map(row =>
							row.id === editingRowId
								? {
										...row,
										values: { ...form },
										tableRows: tableFields && tableFields.length > 0 ? tableRows : [],
										status: nextStatus === "Draft" ? "Draft" : nextStatus,
										updatedAt: new Date().toISOString(),
										updatedBy: "reports.preparer",
									}
								: row
						)
					)
				}
			} else {
				const newId = onGenerateId
					? onGenerateId(rows.length + 1)
					: buildRecordId(reportCode, rows.length + 1)
				createdRecordId = newId
				if (onCreate) {
					const result = await onCreate(data)
					if (result !== true) {
						const message =
							typeof result === "string" ? result : "Failed to save. Please try again."
						setFormError(message)
						setIsSubmitting(false)
						toast.dismiss(loadingId)
						toast.error(message)
						return false
					}
				} else {
					setRows(prev => [
						{
							id: newId,
							values: { ...form },
							tableRows: tableFields && tableFields.length > 0 ? tableRows : [],
							status: nextStatus,
							updatedAt: new Date().toISOString(),
							updatedBy: "reports.preparer",
						},
						...prev,
					])
				}
			}
		} catch (error) {
			const message = getErrorMessage(error, "Failed to save. Please try again.")
			setFormError(message)
			setIsSubmitting(false)
			toast.dismiss(loadingId)
			toast.error(message)
			return false
		}

		if (isCreateMode && workflowLaunchContext?.issuedItemId) {
			const linkedReportCode = resolveIssuedReportCode(reportCode)
			if (linkedReportCode) {
				const reportNoField = resolveReportNoField(linkedReportCode)
				const reportNoCandidate = reportNoField ? (form[reportNoField] ?? "").trim() : ""
				const reportNo = reportNoCandidate || createdRecordId || undefined
				const linkedAt = new Date().toISOString()
				supplyIssuedRowsState.setValue(prev =>
					linkReportToIssuedRows(prev, workflowLaunchContext.issuedItemId, {
						reportCode: linkedReportCode,
						reportNo,
						createdAt: linkedAt,
					})
				)
				enduserIssuedRowsState.setValue(prev =>
					linkReportToIssuedRows(prev, workflowLaunchContext.issuedItemId, {
						reportCode: linkedReportCode,
						reportNo,
						createdAt: linkedAt,
					})
				)
				pushWorkflowNotification(
					`Workflow: ${linkedReportCode} Created`,
					`${linkedReportCode} was created from issued-item flow (item ID ${workflowLaunchContext.issuedItemId}).`,
					"all"
				)
			}
		}

		resetForm()
		setIsSubmitting(false)
		toast.dismiss(loadingId)
		toast.success(editingRowId ? "Record saved." : "Record created.")
		return true
	}

	async function updateStatus(id: string, nextStatus: GamStatus) {
		const loadingId = toast.loading(`Updating status to ${nextStatus}...`)
		try {
			if (onStatusChange) {
				await onStatusChange(id, nextStatus, actionReason.trim() || undefined)
			} else {
				setRows(prev =>
					prev.map(row => {
						if (row.id !== id) return row
						return {
							...row,
							status: nextStatus,
							note: actionReason.trim() || row.note,
							updatedAt: new Date().toISOString(),
							updatedBy: "reports.approver",
						}
					})
				)
			}
			toast.dismiss(loadingId)
			toast.success(`Status updated to ${nextStatus}.`)
		} catch (error) {
			const message = getErrorMessage(error, "Failed to update status.")
			setActionError(message)
			toast.dismiss(loadingId)
			toast.error(message)
		}
	}

	async function logExport(format: "PDF" | "XLSX", id?: string) {
		if (!onExport) return
		const rowsToExport = id ? rows.find(r => r.id === id) : rows[0]
		if (!rowsToExport) return
		const loadingId = toast.loading(`Exporting ${format}...`)
		try {
			await onExport(format, rowsToExport, fields, tableFields)
			toast.dismiss(loadingId)
			toast.success(`${format} exported.`)
		} catch (error) {
			const message = getErrorMessage(error, `Failed to export ${format}.`)
			toast.dismiss(loadingId)
			toast.error(message)
		}
	}

	if (isLoading) {
		return (
			<PsmsModulePage
				title={title}
				description={description}
				headerChildren={
					<ModuleHeaderActions
						createLabel={`Create ${reportCode}`}
						onCreate={openCreateModal}
						storyTitle={`${title} User Stories`}
						story={story}
						regulatoryBasis={regulatoryBasis}
						acceptanceChecks={acceptanceChecks}
						schemaReference={schemaMetadata.table}
						schemaColumns={schemaMetadata.columns}
						schemaTables={schemaMetadata.tables}
					/>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<ModuleHeaderActions
					createLabel={`Create ${reportCode}`}
					onCreate={openCreateModal}
					storyTitle={`${title} User Stories`}
					story={story}
					regulatoryBasis={regulatoryBasis}
					acceptanceChecks={acceptanceChecks}
					schemaReference={schemaMetadata.table}
					schemaColumns={schemaMetadata.columns}
					schemaTables={schemaMetadata.tables}
				/>
			}
		>
			<div className="space-y-4">
				<ModuleSection>
					<div className="psms-stats-grid grid gap-3 md:grid-cols-5">
						<ModuleMetricCard
							label="Total"
							value={summary.total}
							icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("All")
								setPage(1)
							}}
							tooltipText="Click to filter All Statuses"
							active={statusFilter === "All"}
						/>
						<ModuleMetricCard
							label="Draft"
							value={summary.draft}
							icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Draft")
								setPage(1)
							}}
							tooltipText="Click to filter Draft"
							active={statusFilter === "Draft"}
						/>
						<ModuleMetricCard
							label="Submitted"
							value={summary.submitted}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Submitted")
								setPage(1)
							}}
							tooltipText="Click to filter Submitted"
							active={statusFilter === "Submitted"}
						/>
						<ModuleMetricCard
							label="Approved"
							value={summary.approved}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Approved")
								setPage(1)
							}}
							tooltipText="Click to filter Approved"
							active={statusFilter === "Approved"}
						/>
						<ModuleMetricCard
							label="Closed"
							value={summary.closed}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
							onClick={() => {
								setStatusFilter("Closed")
								setPage(1)
							}}
							tooltipText="Click to filter Closed"
							active={statusFilter === "Closed"}
						/>
					</div>
				</ModuleSection>

				<ModuleSection>
					<div
						className={`rounded-lg border p-4 ${reportCode === "IIRUP" ? "bg-card text-card-foreground" : "bg-background"}`}
					>
						<ModuleSearchFilterRow>
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search records"
								className={`rounded-md border px-3 py-2 text-sm md:col-span-2 ${reportCode === "IIRUP" ? "bg-background text-foreground" : "bg-background"}`}
							/>
							<select
								value={statusFilter}
								onChange={event => setStatusFilter(event.target.value as GamStatus | "All")}
								className={`rounded-md border px-3 py-2 text-sm ${reportCode === "IIRUP" ? "bg-background text-foreground" : "bg-background"}`}
							>
								<option value="All">All Statuses</option>
								<option value="Draft">Draft</option>
								<option value="Submitted">Submitted</option>
								<option value="Approved">Approved</option>
								<option value="Closed">Closed</option>
								<option value="Returned">Returned</option>
								<option value="Cancelled">Cancelled</option>
							</select>
						</ModuleSearchFilterRow>

						<ModuleTableShell>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">{reportCode} No.</th>
										{fields.slice(0, 4).map(field => (
											<th key={`header-${field.id}`} className="px-3 py-2 text-left">
												{field.label}
											</th>
										))}
										<th className="px-3 py-2 text-left">Status</th>
										<th className="px-3 py-2 text-left">Actions</th>
									</tr>
								</thead>
								<tbody>
									{paginatedRows.length === 0 && (
										<tr>
											<td
												colSpan={fields.length + 4}
												className="text-muted-foreground px-3 py-8 text-center text-sm"
											>
												No records found.
											</td>
										</tr>
									)}
									{paginatedRows.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="px-3 py-2 font-medium">
												<p>{row.id}</p>
												<p className="text-muted-foreground text-xs">
													{formatDateTime(row.updatedAt)}
												</p>
											</td>
											{fields.slice(0, 4).map(field => (
												<td
													key={`${row.id}-${field.id}`}
													className="text-muted-foreground px-3 py-2 text-xs"
												>
													{getRowValues(row)[field.id] || "-"}
												</td>
											))}
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(row.status)}`}
												>
													{row.status}
												</span>
											</td>
											<td className="px-3 py-2">
												<DataTableRowActions
													row={row}
													onView={target => openViewModal(target)}
													onEdit={target => openEditModal(target)}
													onDelete={target => {
														if (onDelete) {
															void (async () => {
																const loadingId = toast.loading("Deleting record...")
																try {
																	await onDelete(target.id)
																	toast.dismiss(loadingId)
																	toast.success("Record deleted.")
																} catch (error) {
																	const message = getErrorMessage(error, "Failed to delete record.")
																	toast.dismiss(loadingId)
																	toast.error(message)
																}
															})()
															return
														}
														setRows(prev => prev.filter(current => current.id !== target.id))
														toast.success("Record deleted.")
													}}
													customActions={[
														...(row.status === "Draft"
															? [
																	{
																		label: "Submit",
																		onClick: (target: GamRow) =>
																			updateStatus(target.id, "Submitted"),
																	},
																]
															: []),
														{
															label: "Export PDF",
															onClick: (target: GamRow) => logExport("PDF", target.id),
														},
														{
															label: "Export XLSX",
															onClick: (target: GamRow) => logExport("XLSX", target.id),
														},
													]}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</ModuleTableShell>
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
				</ModuleSection>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				viewMode={viewMode}
				title={viewMode ? `View ${title}` : editingRowId ? `Edit ${title}` : `Add ${title}`}
				description={
					viewMode
						? "Viewing record details with table fields in tabular format."
						: "Left side is form input, right side is live document preview."
				}
				createLabel={
					viewMode ? "Close" : editingRowId ? "Save and Submit" : `Create and Submit ${reportCode}`
				}
				onReset={viewMode ? undefined : resetForm}
				error={formError}
				onSaveDraft={
					viewMode
						? undefined
						: async () => {
								const success = await saveRecord("Draft")
								if (success) {
									setIsCreateOpen(false)
								}
							}
				}
				onCreate={
					viewMode
						? () => setIsCreateOpen(false)
						: async () => {
								const success = await saveRecord("Submitted")
								if (success) {
									setIsCreateOpen(false)
								}
							}
				}
				showActions={
					viewMode && editingRowId
						? rows.find(r => r.id === editingRowId)?.status !== "Closed"
						: false
				}
				actionReason={actionReason}
				onActionReasonChange={setActionReason}
				onExportPdf={
					viewMode && editingRowId && onExport ? () => logExport("PDF", editingRowId) : undefined
				}
				onExportXlsx={
					viewMode && editingRowId && onExport ? () => logExport("XLSX", editingRowId) : undefined
				}
				onApprove={
					viewMode && editingRowId
						? () => {
								updateStatus(editingRowId, "Approved")
								setIsCreateOpen(false)
							}
						: undefined
				}
				onClose={
					viewMode && editingRowId
						? () => {
								updateStatus(editingRowId, "Closed")
								setIsCreateOpen(false)
							}
						: undefined
				}
				onReturn={
					viewMode && editingRowId
						? () => {
								if (actionReason.trim().length < 5) {
									setActionError("Return action requires a reason (minimum 5 characters).")
									return
								}
								updateStatus(editingRowId, "Returned")
								setActionReason("")
								setIsCreateOpen(false)
							}
						: undefined
				}
				onCancel={
					viewMode && editingRowId
						? () => {
								if (actionReason.trim().length < 5) {
									setActionError("Cancel action requires a reason (minimum 5 characters).")
									return
								}
								updateStatus(editingRowId, "Cancelled")
								setActionReason("")
								setIsCreateOpen(false)
							}
						: undefined
				}
				actionError={actionError}
				loading={isSubmitting}
				form={
					viewMode ? (
						<div className="text-muted-foreground flex h-full items-center justify-center">
							<p>View mode - see preview on the right</p>
						</div>
					) : reportCode === "RIS" && tableFields ? (
						<RISForm
							form={form}
							setForm={setForm}
							tableRows={tableRows}
							setTableRows={setTableRows}
							tableFields={tableFields}
							onAddRow={() => setTableRows(prev => [...prev, buildInitialTableRow(tableFields)])}
							onRemoveRow={index => setTableRows(prev => prev.filter((_, i) => i !== index))}
						/>
					) : reportCode === "IIRUP" ? (
						<div className="space-y-4">
							{getIirupFieldSections(fields).map(section => (
								<div key={section.label} className="space-y-3">
									<div className="border-b border-emerald-500 pb-1">
										<p className="text-xs font-semibold tracking-wide text-emerald-700 dark:text-emerald-300">
											{section.label}
										</p>
									</div>
									<div className="space-y-3">
										{section.fields.map(field => (
											<div key={field.id}>
												<label className="mb-1 block text-xs font-medium">
													{field.label}
													{field.required ? " *" : ""}
												</label>
												{renderFieldInput(field, form[field.id] ?? "", value =>
													updateFormField(field.id, value)
												)}
											</div>
										))}
									</div>
								</div>
							))}
						</div>
					) : tableFields && tableFields.length > 0 ? (
						<Tabs value={formTab} onValueChange={value => setFormTab(value as "basic" | "details")}>
							<TabsList className="grid w-full grid-cols-2">
								<TabsTrigger value="basic">
									{reportCode === "SPLC" ? "Header" : "Basic Info"}
								</TabsTrigger>
								<TabsTrigger value="details">
									{reportCode === "SPLC" ? "Entries" : "Details"}
								</TabsTrigger>
							</TabsList>

							<TabsContent value="basic" className="mt-6 space-y-8">
								{reportCode === "PTR" ? (
									<>
										{/* Document Information Section */}
										<div className="bg-background dark:border-border overflow-hidden rounded-lg border border-slate-200 shadow-sm">
											<div className="bg-muted dark:border-border border-b border-slate-200 px-6 py-4">
												<h3 className="dark:text-foreground text-sm font-medium text-slate-900">
													Document Information
												</h3>
											</div>
											<div className="p-6">
												<div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
													{[
														"entityName",
														"fundCluster",
														"fromAccountableOfficerAgencyFundCluster",
														"toAccountableOfficerAgencyFundCluster",
														"ptrDate",
													].map(id => {
														const field = fields.find(f => f.id === id)
														if (!field) return null
														const isFullWidth = [
															"fromAccountableOfficerAgencyFundCluster",
															"toAccountableOfficerAgencyFundCluster",
														].includes(id)

														return (
															<div key={field.id} className={isFullWidth ? "md:col-span-2" : ""}>
																<label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
																	{field.label}
																	{field.required ? (
																		<span className="text-slate-500 dark:text-slate-400"> *</span>
																	) : (
																		""
																	)}
																</label>
																{renderFieldInput(field, form[field.id] ?? "", value =>
																	updateFormField(field.id, value)
																)}
															</div>
														)
													})}
												</div>
											</div>
										</div>

										{/* Transfer Details Section */}
										<div className="bg-background dark:border-border overflow-hidden rounded-lg border border-slate-200 shadow-sm">
											<div className="bg-muted dark:border-border border-b border-slate-200 px-6 py-4">
												<h3 className="dark:text-foreground text-sm font-medium text-slate-900">
													Transfer Details
												</h3>
											</div>
											<div className="p-6">
												<div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
													{/* Transfer Type */}
													{["transferType"].map(id => {
														const field = fields.find(f => f.id === id)
														if (!field) return null
														return (
															<div key={field.id}>
																<label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
																	{field.label}
																	{field.required ? (
																		<span className="text-slate-500 dark:text-slate-400"> *</span>
																	) : (
																		""
																	)}
																</label>
																{renderFieldInput(field, form[field.id] ?? "", value =>
																	updateFormField(field.id, value)
																)}
															</div>
														)
													})}

													{/* Others Specify (conditionally rendered next to Transfer Type) */}
													{form["transferType"] === "Others" ? (
														(() => {
															const field = fields.find(f => f.id === "othersSpecify")
															if (!field) return null
															return (
																<div key={field.id}>
																	<label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
																		{field.label}
																	</label>
																	{renderFieldInput(field, form[field.id] ?? "", value =>
																		updateFormField(field.id, value)
																	)}
																</div>
															)
														})()
													) : (
														<div className="hidden md:block"></div> /* Empty grid cell to maintain alignment */
													)}

													{/* Reason For Transfer (Full Width) */}
													{["reasonForTransfer"].map(id => {
														const field = fields.find(f => f.id === id)
														if (!field) return null
														return (
															<div key={field.id} className="md:col-span-2">
																<label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
																	{field.label}
																	{field.required ? (
																		<span className="text-slate-500 dark:text-slate-400"> *</span>
																	) : (
																		""
																	)}
																</label>
																{renderFieldInput(field, form[field.id] ?? "", value =>
																	updateFormField(field.id, value)
																)}
															</div>
														)
													})}
												</div>
											</div>
										</div>

										{/* Signatories Section */}
										<div className="bg-background dark:border-border overflow-hidden rounded-lg border border-slate-200 shadow-sm">
											<div className="bg-muted dark:border-border border-b border-slate-200 px-6 py-4">
												<h3 className="dark:text-foreground text-sm font-medium text-slate-900">
													Signatories
												</h3>
											</div>
											<div className="p-6">
												<div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
													{[
														{
															label: "Approved By",
															ids: [
																"approvedBySig",
																"approvedByName",
																"approvedByDesignation",
																"approvedByDate",
															],
														},
														{
															label: "Released / Issued By",
															ids: [
																"releasedIssuedBySig",
																"releasedIssuedByName",
																"releasedIssuedByDesignation",
																"releasedIssuedByDate",
															],
														},
														{
															label: "Received By",
															ids: [
																"receivedBySig",
																"receivedByName",
																"receivedByDesignation",
																"receivedByDate",
															],
														},
													].map(section => (
														<div
															key={section.label}
															className="bg-muted dark:border-border flex flex-col rounded-lg border border-slate-200 p-5 shadow-sm"
														>
															<h4 className="mb-5 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
																{section.label}
															</h4>
															<div className="flex-1 space-y-4">
																{section.ids.map(id => {
																	const field = fields.find(f => f.id === id)
																	if (!field) return null
																	return (
																		<div key={field.id}>
																			<label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
																				{field.label}
																				{field.required ? (
																					<span className="text-slate-500 dark:text-slate-400">
																						{" "}
																						*
																					</span>
																				) : (
																					""
																				)}
																			</label>
																			{renderFieldInput(field, form[field.id] ?? "", value =>
																				updateFormField(field.id, value)
																			)}
																		</div>
																	)
																})}
															</div>
														</div>
													))}
												</div>
											</div>
										</div>
									</>
								) : (
									/* Default Layout for non-PTR */
									<div className="bg-background dark:border-border overflow-hidden rounded-lg border border-slate-200 shadow-sm">
										<div className="p-6">
											<div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
												{fields
													.filter(field => {
														if (field.id === "othersSpecify" && form["transferType"] !== "Others")
															return false
														return true
													})
													.map(field => {
														// Automatically expand known long fields or standard textareas if id implies it
														const isLongField = [
															"reasonForTransfer",
															"description",
															"remarks",
														].some(term => field.id.toLowerCase().includes(term))

														return (
															<div key={field.id} className={isLongField ? "md:col-span-2" : ""}>
																<label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
																	{field.label}
																	{field.required ? (
																		<span className="text-slate-500 dark:text-slate-400"> *</span>
																	) : (
																		""
																	)}
																</label>
																{renderFieldInput(field, form[field.id] ?? "", value =>
																	updateFormField(field.id, value)
																)}
															</div>
														)
													})}
											</div>
										</div>
									</div>
								)}
							</TabsContent>

							<TabsContent value="details" className="mt-6 space-y-4">
								<div className="bg-background dark:border-border overflow-hidden rounded-lg border border-slate-200 shadow-sm">
									<div className="overflow-x-auto">
										<table className="dark:divide-border min-w-full divide-y divide-slate-200 text-sm">
											<thead className="bg-muted">
												<tr>
													{tableFields.map(field => (
														<th
															key={`table-header-${field.id}`}
															className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
														>
															{field.label}
														</th>
													))}
													<th className="w-24 px-4 py-3 text-center text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
														Action
													</th>
												</tr>
											</thead>
											<tbody className="bg-background dark:divide-border divide-y divide-slate-200">
												{tableRows.length === 0 ? (
													<tr>
														<td colSpan={tableFields.length + 1} className="px-4 py-12 text-center">
															<span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
																No items added
															</span>
															<span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">
																Click &quot;Add Row&quot; below to input details.
															</span>
														</td>
													</tr>
												) : (
													tableRows.map((row, rowIndex) => (
														<tr key={rowIndex} className="hover:bg-muted/50 transition-colors">
															{tableFields.map(field => (
																<td key={`${rowIndex}-${field.id}`} className="px-4 py-3 align-top">
																	{renderFieldInput(field, row[field.id] ?? "", value =>
																		setTableRows(prev =>
																			prev.map((r, i) =>
																				i === rowIndex ? { ...r, [field.id]: value } : r
																			)
																		)
																	)}
																</td>
															))}
															<td className="px-4 py-3 text-center align-top">
																<button
																	type="button"
																	onClick={() =>
																		setTableRows(prev => prev.filter((_, i) => i !== rowIndex))
																	}
																	className="inline-flex items-center justify-center rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 focus:ring-2 focus:ring-rose-500 focus:ring-offset-1 focus:outline-none dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
																>
																	Remove
																</button>
															</td>
														</tr>
													))
												)}
											</tbody>
										</table>
									</div>

									{/* Footer Action Area */}
									<div className="bg-muted dark:border-border border-t border-slate-200 px-4 py-3">
										<button
											type="button"
											onClick={() =>
												setTableRows(prev => [...prev, buildInitialTableRow(tableFields)])
											}
											className="bg-background hover:bg-muted dark:border-border inline-flex items-center justify-center rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors focus:ring-2 focus:ring-slate-900 focus:ring-offset-1 focus:outline-none dark:text-slate-300"
										>
											+ Add Row
										</button>
									</div>
								</div>
							</TabsContent>
						</Tabs>
					) : (
						<div className="space-y-3">
							{fields
								.filter(field => {
									// Hide othersSpecify unless "Others" transfer type is selected
									if (field.id === "othersSpecify" && form["transferType"] !== "Others") {
										return false
									}
									return true
								})
								.map(field => (
									<div key={field.id}>
										<label className="mb-1 block text-xs font-medium">
											{field.label}
											{field.required ? " *" : ""}
										</label>
										{renderFieldInput(field, form[field.id] ?? "", value =>
											updateFormField(field.id, value)
										)}
									</div>
								))}
						</div>
					)
				}
				preview={
					renderPreview ? (
						renderPreview({
							form,
							tableRows,
							reportCode,
							editingRowId,
							rowCount: rows.length,
						})
					) : reportCode === "RLSDDP" ? (
						<RlsddpPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							departmentOffice={form.departmentOffice ?? ""}
							accountableOfficer={form.accountableOfficer ?? ""}
							designation={form.designation ?? ""}
							policeNotified={form.policeNotified ?? ""}
							policeStation={form.policeStation ?? ""}
							policeNotifiedDate={form.policeNotifiedDate ?? ""}
							rlsddpNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
							rlsddpDate={form.rlsddpDate ?? ""}
							parNo={form.parNo ?? ""}
							parDate={form.parDate ?? ""}
							statusOfProperty={form.statusOfProperty ?? ""}
							propertyNo={form.propertyNo ?? ""}
							description={form.description ?? ""}
							acquisitionCost={form.acquisitionCost ?? ""}
							circumstance={form.circumstance ?? ""}
							accountableOfficerSignature={form.accountableOfficerSignature ?? ""}
							accountableOfficerDate={form.accountableOfficerDate ?? ""}
							governmentIssuedId={form.governmentIssuedId ?? ""}
							idNo={form.idNo ?? ""}
							dateIssued={form.dateIssued ?? ""}
							immediateSupervisorSignature={form.immediateSupervisorSignature ?? ""}
							immediateSupervisorDate={form.immediateSupervisorDate ?? ""}
							subscribedDay={form.subscribedDay ?? ""}
							subscribedMonth={form.subscribedMonth ?? ""}
							docNo={form.docNo ?? ""}
							pageNo={form.pageNo ?? ""}
							bookNo={form.bookNo ?? ""}
							seriesOf={form.seriesOf ?? ""}
							notaryPublic={form.notaryPublic ?? ""}
						/>
					) : reportCode === "ICS" ? (
						<IcsPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							icsNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
							quantity={form.quantity ?? ""}
							unit={form.unit ?? ""}
							unitCost={form.unitCost ?? ""}
							totalCost={form.totalCost ?? ""}
							description={form.description ?? ""}
							inventoryItemNo={form.inventoryItemNo ?? ""}
							estimatedUsefulLife={form.estimatedUsefulLife ?? ""}
							receivedFromName={form.receivedFromName ?? ""}
							receivedFromPosition={form.receivedFromPosition ?? ""}
							receivedFromDate={form.receivedFromDate ?? ""}
							receivedByName={form.receivedByName ?? ""}
							receivedByPosition={form.receivedByPosition ?? ""}
							receivedByDate={form.receivedByDate ?? ""}
						/>
					) : reportCode === "PAR" ? (
						<ParPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							parNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
							quantity={form.quantity ?? ""}
							unit={form.unit ?? ""}
							description={form.description ?? ""}
							propertyNumber={form.propertyNumber ?? ""}
							dateAcquired={form.dateApproved ?? ""}
							amount={form.amount ?? ""}
							receivedByName={form.receivedByName ?? ""}
							receivedByPosition={form.receivedByPosition ?? ""}
							receivedByDate={form.receivedByDate ?? ""}
							issuedByName={form.issuedByName ?? ""}
							issuedByPosition={form.issuedByPosition ?? ""}
							issuedByDate={form.issuedByDate ?? ""}
						/>
					) : reportCode === "PC" ? (
						<PropertyCardPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							propertyPlantEquipment={form.propertyPlantEquipment ?? ""}
							description={form.description ?? ""}
							propertyNumber={form.propertyNumber ?? ""}
							propertyCardNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
							tableRows={tableRows.map(row => ({
								entryDate: row.entryDate ?? "",
								referenceParNo: row.referenceParNo ?? "",
								receiptQty: row.receiptQty ?? "",
								issueTransferDisposalQty: row.issueTransferDisposalQty ?? "",
								issueTransferDisposalOfficeOfficer: row.issueTransferDisposalOfficeOfficer ?? "",
								balanceQty: row.balanceQty ?? "",
								amount: row.amount ?? "",
								remarks: row.remarks ?? "",
							}))}
						/>
					) : reportCode === "IIRUP" ? (
						<IirupPreview
							entityName={form.entityName ?? ""}
							nameOfAccountableOfficer={form.nameOfAccountableOfficer ?? ""}
							designation={form.designation ?? ""}
							station={form.station ?? ""}
							fundCluster={form.fundCluster ?? ""}
							asAt={form.asAt ?? ""}
							iiruspNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
							requestedBy={form.accountableOfficerSignatory ?? ""}
							approvedBy={form.authorizedOfficialSignatory ?? ""}
							accountableOfficerDesignation={form.accountableOfficerDesignationFooter ?? ""}
							authorizedOfficialDesignation={form.authorizedOfficialDesignation ?? ""}
							inspectionOfficerSignatory={form.inspectionOfficerSignatory ?? ""}
							witnessSignatory={form.witnessSignatory ?? ""}
							witnessDispositionDay={form.witnessDispositionDay ?? ""}
							witnessDispositionMonth={form.witnessDispositionMonth ?? ""}
							entries={[
								{
									dateAcquired: form.dateAcquired ?? "",
									particularsArticles: form.particularsArticles ?? "",
									propertyNo: form.propertyNo ?? "",
									qty: form.qty ?? "",
									unitCost: form.unitCost ?? "",
									totalCost: form.totalCost ?? "",
									accumulatedDepreciation: form.accumulatedDepreciation ?? "",
									carryingAmount: form.carryingAmount ?? "",
									remarks: form.remarks ?? "",
									sale: form.sale ?? "",
									transfer: form.transfer ?? "",
									destruction: form.destruction ?? "",
									othersSpecify: form.othersSpecify ?? "",
									total: form.total ?? "",
									appraisedValue: form.appraisedValue ?? "",
									recordOfSalesOrNo: form.recordOfSalesOrNo ?? "",
									recordOfSalesAmount: form.recordOfSalesAmount ?? "",
								},
							]}
						/>
					) : reportCode === "RIS" ? (
						<RISPreview
							data={{
								entityName: form.entityName ?? "",
								fundCluster: form.fundCluster ?? "",
								division: form.division ?? "",
								office: form.office ?? "",
								rcCode: form.rcCode ?? "",
								risNo: form.risNo ?? "",
								purpose: form.purpose ?? "",
								requestedBy: form.requestedBy ?? "",
								approvedBy: form.approvedBy ?? "",
								issuedBy: form.issuedBy ?? "",
								receivedBy: form.receivedBy ?? "",
								requestedByDesig: form.requestedByDesig ?? "",
								approvedByDesig: form.approvedByDesig ?? "",
								issuedByDesig: form.issuedByDesig ?? "",
								receivedByDesig: form.receivedByDesig ?? "",
								requestedByDate: form.requestedByDate ?? "",
								approvedByDate: form.approvedByDate ?? "",
								issuedByDate: form.issuedByDate ?? "",
								receivedByDate: form.receivedByDate ?? "",
							}}
							tableRows={tableRows.map(row => ({
								stockNo: row.stockNo ?? "",
								unit: row.unit ?? "",
								description: row.description ?? "",
								quantity: row.quantity ?? "",
								stockYes: row.stockYes ?? "",
								stockNo_: row.stockNo_ ?? "",
								issueQuantity: row.issueQuantity ?? "",
								remarks: row.remarks ?? "",
							}))}
						/>
					) : reportCode === "PTR" ? (
						<PtrPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							fromAccountableOfficer={form.fromAccountableOfficerAgencyFundCluster ?? ""}
							toAccountableOfficer={form.toAccountableOfficerAgencyFundCluster ?? ""}
							ptrNo={buildRecordId(reportCode, rows.length + 1)}
							date={form.ptrDate ?? ""}
							transferType={form.transferType ?? ""}
							othersSpecify={form.othersSpecify ?? ""}
							reasonForTransfer={form.reasonForTransfer ?? ""}
							approvedBy={{
								sig: form.approvedBySig ?? "",
								name: form.approvedByName ?? "",
								designation: form.approvedByDesignation ?? "",
								date: form.approvedByDate ?? "",
							}}
							releasedBy={{
								sig: form.releasedIssuedBySig ?? "",
								name: form.releasedIssuedByName ?? "",
								designation: form.releasedIssuedByDesignation ?? "",
								date: form.releasedIssuedByDate ?? "",
							}}
							receivedBy={{
								sig: form.receivedBySig ?? "",
								name: form.receivedByName ?? "",
								designation: form.receivedByDesignation ?? "",
								date: form.receivedByDate ?? "",
							}}
							lines={tableRows.map(row => ({
								dateAcquired: row.dateAcquired ?? "",
								propertyNo: row.propertyNo ?? "",
								description: row.description ?? "",
								amount: row.amount ?? "",
								conditionOfPPE: row.conditionOfPpe ?? "",
							}))}
						/>
					) : reportCode === "PPELC" ? (
						<PPELCPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							propertyPlantEquipment={form.propertyPlantEquipment ?? ""}
							description={form.description ?? ""}
							objectAccountCode={form.objectAccountCode ?? ""}
							estimatedUsefulLife={form.estimatedUsefulLife ?? ""}
							rateOfDepreciation={form.rateOfDepreciation ?? ""}
							entryDate={tableRows[0]?.entryDate ?? ""}
							reference={tableRows[0]?.reference ?? ""}
							qty={tableRows[0]?.qty ?? ""}
							receiptQty={tableRows[0]?.receiptQty ?? ""}
							unitCost={tableRows[0]?.unitCost ?? ""}
							totalCost={tableRows[0]?.totalCost ?? ""}
							accumulatedDepreciation={tableRows[0]?.accumulatedDepreciation ?? ""}
							accumulatedImpairmentLosses={tableRows[0]?.accumulatedImpairmentLosses ?? ""}
							adjustmentsIssuesTransfer={tableRows[0]?.adjustmentsIssuesTransfer ?? ""}
							adjustedCost={tableRows[0]?.adjustedCost ?? ""}
							repairHistory={tableRows[0]?.repairHistory ?? ""}
							natureOfRepair={tableRows[0]?.natureOfRepair ?? ""}
							amount={tableRows[0]?.amount ?? ""}
							ppelcNo={editingRowId ?? buildRecordId(reportCode, rows.length + 1)}
						/>
					) : reportCode === "SPLC" ? (
						<SplcPreview
							entityName={form.entityName ?? ""}
							fundCluster={form.fundCluster ?? ""}
							semiExpendableProperty={form.semiExpendableProperty ?? ""}
							semiExpendablePropertyNumber={form.semiExpendablePropertyNumber ?? ""}
							description={form.description ?? ""}
							uacsObjectCode={form.uacsObjectCode ?? ""}
							repairHistory={form.repairHistory ?? ""}
							entries={tableRows.map(row => ({
								entryDate: row.entryDate ?? "",
								reference: row.reference ?? "",
								receiptQty: row.receiptQty ?? "",
								unitCost: row.unitCost ?? "",
								totalCost: row.totalCost ?? "",
								issuesTransfersAdjustments: row.issuesTransfersAdjustments ?? "",
								accumulatedImpairmentLosses: row.accumulatedImpairmentLosses ?? "",
								adjustedCost: row.adjustedCost ?? "",
								natureOfRepair: row.natureOfRepair ?? "",
								amount: row.amount ?? "",
							}))}
							onEditEntry={viewMode ? undefined : entryIndex => editEntryFromPreview(entryIndex)}
							onDeleteEntry={
								viewMode ? undefined : entryIndex => deleteEntryFromPreview(entryIndex)
							}
							activeEntryIndex={activeTableRowIndex}
						/>
					) : reportCode === "SC" ? (
						<StockCardPreview
							stockCardNo={
								viewMode && editingRowId ? editingRowId : buildRecordId(reportCode, rows.length + 1)
							}
							itemCode={form.itemCode ?? ""}
							itemName={form.itemName ?? ""}
							warehouse={form.warehouse ?? ""}
							receiptQty={form.receiptQty ?? ""}
							issueQty={form.issueQty ?? ""}
							balanceQty={form.balanceQty ?? ""}
							referenceDoc={form.referenceDoc ?? ""}
							transactionDate={form.transactionDate ?? ""}
							status={
								viewMode && editingRowId
									? (rows.find(r => r.id === editingRowId)?.status ?? "Draft")
									: undefined
							}
						/>
					) : (
						<div>
							{!viewMode && (
								<div className="mb-3 flex items-center justify-end">
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => logExport("PDF")}
									>
										PDF Preview
									</Button>
								</div>
							)}
							<div className={`bg-background rounded-md border p-6 ${viewMode ? "shadow-sm" : ""}`}>
								<h4
									className={`mb-4 text-center font-semibold tracking-wide ${viewMode ? "text-2xl" : "text-3xl"}`}
								>
									{title.toUpperCase()}
								</h4>
								<div
									className={`grid gap-2 border p-3 text-xs ${viewMode ? "md:grid-cols-3" : "md:grid-cols-2"}`}
								>
									<p>
										<span className="font-semibold">Document No:</span>{" "}
										{viewMode && editingRowId
											? editingRowId
											: buildRecordId(reportCode, rows.length + 1)}
									</p>
									<p>
										<span className="font-semibold">Prepared Date:</span>{" "}
										{viewMode && editingRowId
											? rows.find(r => r.id === editingRowId)?.updatedAt
												? new Date(
														rows.find(r => r.id === editingRowId)!.updatedAt
													).toLocaleDateString("en-PH")
												: "-"
											: new Date().toLocaleDateString("en-PH")}
									</p>
									{viewMode && editingRowId && (
										<p>
											<span className="font-semibold">Status:</span>{" "}
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClassName(rows.find(r => r.id === editingRowId)?.status || "Draft")}`}
											>
												{rows.find(r => r.id === editingRowId)?.status || "Draft"}
											</span>
										</p>
									)}
								</div>

								<table className="mt-4 min-w-full border-collapse text-xs">
									<thead>
										<tr>
											<th className="bg-muted border p-2 text-left">Field</th>
											<th className="bg-muted border p-2 text-left">Value</th>
										</tr>
									</thead>
									<tbody>
										{fields.map(field => (
											<tr key={`preview-${field.id}`}>
												<td className="border p-2 align-top font-medium">{field.label}</td>
												<td className="border p-2 align-top text-slate-700 dark:text-slate-300">
													{formatFieldValue(form[field.id] ?? "", field.type, field.numberType)}
												</td>
											</tr>
										))}
									</tbody>
								</table>

								{tableFields && tableFields.length > 0 && tableRows.length > 0 && (
									<div className="mt-4">
										<h5 className="mb-2 text-sm font-semibold">Table Details</h5>
										<table className="min-w-full border-collapse text-xs">
											<thead>
												<tr>
													{tableFields.map(field => (
														<th
															key={`table-header-${field.id}`}
															className="dark:bg-muted/35 border bg-gray-50 p-2 text-left"
														>
															{field.label}
														</th>
													))}
												</tr>
											</thead>
											<tbody>
												{tableRows.map((row, rowIndex) => (
													<tr key={`table-row-${rowIndex}`}>
														{tableFields.map(field => (
															<td key={`table-cell-${rowIndex}-${field.id}`} className="border p-2">
																{formatFieldValue(
																	row[field.id] ?? "",
																	field.type,
																	field.numberType
																)}
															</td>
														))}
													</tr>
												))}
											</tbody>
										</table>
									</div>
								)}
							</div>
						</div>
					)
				}
			/>
		</PsmsModulePage>
	)
}
