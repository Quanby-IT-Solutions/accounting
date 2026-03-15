"use client"

import { useEffect, useMemo, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { RISForm } from "@/features/gam/components/ris-form"
import { RISPreview } from "@/features/gam/components/ris-preview"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

export type GamFieldType = "text" | "number" | "date" | "textarea" | "select"

export type GamField = {
	id: string
	label: string
	type: GamFieldType
	required?: boolean
	placeholder?: string
	options?: string[]
}

export type GamStatus = "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"

export type GamInitialRow = {
	values: Record<string, string>
	tableRows?: Record<string, string>[]
	status?: GamStatus
	note?: string
}

type GamRow = {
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

export type GamTableField = {
	id: string
	label: string
	type: GamFieldType
	required?: boolean
	placeholder?: string
	options?: string[]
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
}

function buildRecordId(reportCode: string, index: number) {
	return `${reportCode}-2026-${String(index).padStart(4, "0")}`
}

function buildInitialForm(fields: GamField[]) {
	return fields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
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
	if (!row || typeof row !== "object" || !row.tableRows || !Array.isArray(row.tableRows)) {
		return []
	}
	return row.tableRows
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

function statusClassName(status: GamStatus) {
	if (status === "Approved") return "bg-emerald-100 text-emerald-700"
	if (status === "Submitted") return "bg-blue-100 text-blue-700"
	if (status === "Closed") return "bg-violet-100 text-violet-700"
	if (status === "Returned") return "bg-amber-100 text-amber-700"
	if (status === "Cancelled") return "bg-rose-100 text-rose-700"
	return "bg-slate-100 text-slate-700"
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
		RIS: {
			table: "requisition_and_issue_slips",
			columns: [
				"risNo",
				"requestRef",
				"itemName",
				"stockOnHand",
				"quantityIssued",
				"requisitioner",
				"approver",
				"issueDate",
				"status",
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
		IAR: {
			table: "inspection_and_acceptance_reports",
			columns: [
				"iarNo",
				"poNo",
				"supplier",
				"deliveryDate",
				"itemName",
				"acceptedQty",
				"rejectedQty",
				"inspectionRemarks",
				"status",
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
				{
					name: "rsmi_recapitulation_supply_rows",
					columns: ["id", "rsmiId", "lineNo", "stockNo", "quantity", "createdAt", "updatedAt"],
				},
				{
					name: "rsmi_recapitulation_accounting_rows",
					columns: [
						"id",
						"rsmiId",
						"lineNo",
						"unitCost",
						"totalCost",
						"uacsObjectCode",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		WMR: {
			table: "waste_material_reports",
			columns: [
				"wmrNo",
				"sourceProcess",
				"wasteType",
				"quantity",
				"assessedValue",
				"disposition",
				"referenceDoc",
				"status",
			],
		},
		PTR: {
			table: "property_transfer_reports",
			columns: [
				"ptrNo",
				"propertyNo",
				"fromOfficer",
				"toOfficer",
				"transferDate",
				"reason",
				"sourceDoc",
				"status",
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
			tables: [
				{
					name: "rlsddp_reports",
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
				{
					name: "rlsddp_attachments",
					columns: [
						"id",
						"rlsddpReportId",
						"lineNo",
						"fileName",
						"fileUrl",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		IIRUP: {
			table: "iirup_reports",
			columns: [
				"iirupNo",
				"propertyNo",
				"description",
				"condition",
				"recommendedDisposition",
				"inspectionDate",
				"committeeLead",
				"status",
			],
		},
		PPELC: {
			table: "ppelc_reports",
			columns: [
				"ppelcNo",
				"period",
				"assetClass",
				"beginningBalance",
				"additions",
				"deductions",
				"endingBalance",
				"status",
			],
		},
		SPC: {
			table: "spc_reports",
			columns: [
				"spcNo",
				"itemCode",
				"itemName",
				"warehouse",
				"stockNo",
				"unit",
				"unitCost",
				"onHandQty",
				"status",
			],
		},
		SPLC: {
			table: "splc_reports",
			columns: [
				"splcNo",
				"propertyNo",
				"description",
				"location",
				"custodian",
				"acquisitionCost",
				"accumulatedDepreciation",
				"bookValue",
				"status",
			],
		},
		REGSPI: {
			table: "reg_spi_reports",
			columns: [
				"regSpiNo",
				"itemCode",
				"itemName",
				"stockNo",
				"unit",
				"quantity",
				"unitCost",
				"totalCost",
				"status",
			],
		},
		ITR: {
			table: "itr_reports",
			columns: [
				"itrNo",
				"itemCode",
				"itemName",
				"fromLocation",
				"toLocation",
				"transferQty",
				"transferDate",
				"reason",
				"status",
			],
		},
		RRSP: {
			table: "rrsp_reports",
			columns: [
				"rrspNo",
				"itemCode",
				"itemName",
				"receivedQty",
				"inspectedQty",
				"acceptedQty",
				"rejectedQty",
				"inspectionDate",
				"status",
			],
		},
		RSPI: {
			table: "rspi_reports",
			columns: [
				"rspiNo",
				"itemCode",
				"itemName",
				"beginningQty",
				"receivedQty",
				"issuedQty",
				"endingQty",
				"period",
				"status",
			],
		},
		RPCSP: {
			table: "rpcsp_reports",
			columns: [
				"rpcspNo",
				"period",
				"fundCluster",
				"itemCode",
				"itemName",
				"cardQty",
				"physicalQty",
				"explanation",
				"status",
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
		RLSDDSP: {
			table: "rlsddsp_reports",
			columns: [
				"id",
				"rlsddspNo",
				"incidentType",
				"incidentDate",
				"custodian",
				"itemCode",
				"itemName",
				"quantity",
				"narrative",
				"status",
				"createdById",
				"createdAt",
				"updatedAt",
			],
			tables: [
				{
					name: "rlsddsp_reports",
					columns: [
						"id",
						"rlsddspNo",
						"incidentType",
						"incidentDate",
						"custodian",
						"itemCode",
						"itemName",
						"quantity",
						"narrative",
						"status",
						"createdById",
						"createdAt",
						"updatedAt",
					],
				},
				{
					name: "rlsddsp_attachments",
					columns: [
						"id",
						"rlsddspReportId",
						"lineNo",
						"fileName",
						"fileUrl",
						"createdAt",
						"updatedAt",
					],
				},
			],
		},
		IIRUSP: {
			table: "iirusp_reports",
			columns: [
				"iiruspNo",
				"propertyNo",
				"description",
				"condition",
				"recommendedDisposition",
				"inspectionDate",
				"committeeLead",
				"status",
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

function renderFieldInput(field: GamField, value: string, onChange: (value: string) => void) {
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
			type={field.type}
			value={value}
			onChange={event => onChange(event.target.value)}
			min={field.type === "number" ? 0 : undefined}
			step={field.type === "number" ? "0.01" : undefined}
			className="w-full rounded-md border px-3 py-2 text-sm"
			placeholder={field.placeholder ?? field.label}
		/>
	)
}

function buildInitialTableRow(tableFields: GamTableField[]) {
	return tableFields.reduce<Record<string, string>>((acc, field) => {
		if (field.type === "select" && field.options && field.options.length > 0) {
			const firstOption = field.options[0]
			acc[field.id] = firstOption ?? ""
			return acc
		}
		acc[field.id] = ""
		return acc
	}, {})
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
}: GamReportWorkbenchProps) {
	const resolvedModuleKey = moduleKey ?? `reports-${reportCode.toLowerCase()}`
	const schemaMetadata = resolveSchemaMetadata(reportCode, resolvedModuleKey, fields)
	const initialRowState = useMemo(
		() => buildInitialRows(reportCode, initialRows),
		[reportCode, initialRows],
	)
	const initialExportLogs = useMemo<ExportLog[]>(() => [], [])
	const {
		value: rows,
		setValue: setRows,
		isHydrating: isHydratingRows,
	} = useGamCollectionState<GamRow[]>({
		moduleKey: resolvedModuleKey,
		collectionKey: "rows",
		initialValue: initialRowState,
	})
	const { value: exportLogs, setValue: setExportLogs } = useGamCollectionState<ExportLog[]>({
		moduleKey: resolvedModuleKey,
		collectionKey: "export-logs",
		initialValue: initialExportLogs,
	})
	const [form, setForm] = useState<Record<string, string>>(() => buildInitialForm(fields))
	const [tableRows, setTableRows] = useState<Record<string, string>[]>(() =>
		tableFields && tableFields.length > 0 ? [buildInitialTableRow(tableFields)] : []
	)
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingRowId, setEditingRowId] = useState<string | null>(null)
	const [viewMode, setViewMode] = useState(false)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<GamStatus | "All">("All")
	const [page, setPage] = useState(1)
	const [actionReason, setActionReason] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)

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

	const previewFields = useMemo(() => fields.slice(0, 8), [fields])

	function resetForm() {
		setForm(buildInitialForm(fields))
		setTableRows(tableFields && tableFields.length > 0 ? [buildInitialTableRow(tableFields)] : [])
		setEditingRowId(null)
		setFormError(null)
	}

	function openCreateModal() {
		setEditingRowId(null)
		setForm(buildInitialForm(fields))
		setTableRows(tableFields && tableFields.length > 0 ? [buildInitialTableRow(tableFields)] : [])
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEditModal(row: GamRow) {
		setEditingRowId(row.id)
		setViewMode(false)
		setForm({ ...getRowValues(row) })
		const existingTableRows = getTableRowValues(row)
		setTableRows(
			existingTableRows.length > 0
				? existingTableRows
				: tableFields && tableFields.length > 0
					? [buildInitialTableRow(tableFields)]
					: []
		)
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openViewModal(row: GamRow) {
		setEditingRowId(row.id)
		setViewMode(true)
		setForm({ ...getRowValues(row) })
		const existingTableRows = getTableRowValues(row)
		setTableRows(existingTableRows.length > 0 ? existingTableRows : [])
		setFormError(null)
		setActionError(null)
		setActionReason("")
		setIsCreateOpen(true)
	}

	function saveRecord(nextStatus: GamStatus = "Draft") {
		setFormError(null)

		for (const field of fields) {
			const currentValue = form[field.id] ?? ""
			if (field.required && currentValue.trim().length === 0) {
				setFormError(`Field \"${field.label}\" is required.`)
				return false
			}

			if (field.type === "number" && currentValue.length > 0) {
				const numeric = Number(currentValue)
				if (!Number.isFinite(numeric) || numeric < 0) {
					setFormError(`Field \"${field.label}\" must be a valid non-negative number.`)
					return false
				}
			}
		}

		if (editingRowId) {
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
		} else {
			setRows(prev => [
				{
					id: buildRecordId(reportCode, prev.length + 1),
					values: { ...form },
					tableRows: tableFields && tableFields.length > 0 ? tableRows : [],
					status: nextStatus,
					updatedAt: new Date().toISOString(),
					updatedBy: "reports.preparer",
				},
				...prev,
			])
		}

		resetForm()
		return true
	}

	function updateStatus(id: string, nextStatus: GamStatus) {
		setActionError(null)

		if (
			(nextStatus === "Returned" || nextStatus === "Cancelled") &&
			actionReason.trim().length < 5
		) {
			setActionError("Returned/Cancelled action requires a reason (minimum 5 characters).")
			return
		}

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

	function logExport(format: "PDF" | "XLSX") {
		setExportLogs(prev => [
			{
				id: `EXP-${String(prev.length + 1).padStart(4, "0")}`,
				format,
				edAt: new Date().toISOString(),
				filter: `status=${statusFilter};search=${search || "none"}`,
			},
			...prev,
		])
	}

	if (isHydratingRows) {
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
					<ModuleSearchFilterRow>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search records"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={statusFilter}
							onChange={event => setStatusFilter(event.target.value as GamStatus | "All")}
							className="rounded-md border px-3 py-2 text-sm"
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
						{isHydratingRows ? (
							<div className="p-3">
								<DataTableSkeleton columnCount={fields.length + 4} rowCount={10} />
							</div>
						) : (
							<div
								key={`${statusFilter}-${search}-${page}`}
								className="animate-in fade-in-0 slide-in-from-bottom-1 duration-200"
							>
								<table className="min-w-full divide-y divide-gray-200 text-sm">
									<thead className="bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">{reportCode} No.</th>
											{fields.map(field => (
												<th key={`header-${field.id}`} className="px-3 py-2 text-left">
													{field.label}
												</th>
											))}
											<th className="px-3 py-2 text-left">Status</th>
											<th className="px-3 py-2 text-left">Trail</th>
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
												<td className="px-3 py-2 font-medium">{row.id}</td>
												{fields.map(field => (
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
												<td className="text-muted-foreground px-3 py-2 text-xs">
													<p>{formatDateTime(row.updatedAt)}</p>
													<p>{row.updatedBy}</p>
													{row.note && <p>Note: {row.note}</p>}
												</td>
												<td className="px-3 py-2">
													<DataTableRowActions
														row={row}
														onView={target => openViewModal(target)}
														onEdit={target => openEditModal(target)}
														onDelete={target =>
															setRows(prev => prev.filter(current => current.id !== target.id))
														}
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
																onClick: () => logExport("PDF"),
															},
															{
																label: "Export XLSX",
																onClick: () => logExport("XLSX"),
															},
														]}
													/>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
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
						: "Left side is form entry, right side is live document preview."
				}
				createLabel={
					viewMode ? "Close" : editingRowId ? "Save and Submit" : `Create and Submit ${reportCode}`
				}
				onReset={viewMode ? undefined : resetForm}
				error={formError}
				onSaveDraft={
					viewMode
						? undefined
						: () => {
								if (saveRecord("Draft")) {
									setIsCreateOpen(false)
								}
							}
				}
				onCreate={
					viewMode
						? () => setIsCreateOpen(false)
						: () => {
								if (saveRecord("Submitted")) {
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
							onRemoveRow={(index) => setTableRows(prev => prev.filter((_, i) => i !== index))}
						/>
					) : (
						<div className="grid gap-3 md:grid-cols-2">
							{fields.map(field => (
								<div key={field.id} className={field.type === "textarea" ? "md:col-span-2" : ""}>
									<label className="mb-1 block text-xs font-medium">
										{field.label}
										{field.required ? " *" : ""}
									</label>
									{renderFieldInput(field, form[field.id] ?? "", value =>
										setForm(prev => ({ ...prev, [field.id]: value }))
									)}
								</div>
							))}
							{tableFields && tableFields.length > 0 && (
								<div className="md:col-span-2">
									<div className="bg-card mb-3 rounded-lg border p-4">
										<div className="mb-3 flex items-center justify-between">
											<h3 className="text-sm font-semibold">Table Details</h3>
											<Button
												type="button"
												variant="outline"
												size="sm"
												onClick={() =>
													setTableRows(prev => [...prev, buildInitialTableRow(tableFields)])
												}
											>
												+ Add Row
											</Button>
										</div>
										{tableRows.map((row, rowIndex) => (
											<div key={rowIndex} className="bg-muted/30 mb-4 rounded border p-3">
												<div className="mb-2 flex items-center justify-between">
													<span className="text-xs font-medium">Row {rowIndex + 1}</span>
													{tableRows.length > 1 && (
														<Button
															type="button"
															variant="ghost"
															size="sm"
															className="h-6 text-rose-600 hover:text-rose-700"
															onClick={() =>
																setTableRows(prev => prev.filter((_, i) => i !== rowIndex))
															}
														>
															Remove
														</Button>
													)}
												</div>
												<div className="grid gap-3 md:grid-cols-4">
													{tableFields.map(field => (
														<div
															key={field.id}
															className={field.type === "textarea" ? "md:col-span-4" : ""}
														>
															<label className="mb-1 block text-xs font-medium">
																{field.label}
																{field.required ? " *" : ""}
															</label>
															{renderFieldInput(field, row[field.id] ?? "", value =>
																setTableRows(prev =>
																	prev.map((r, i) =>
																		i === rowIndex ? { ...r, [field.id]: value } : r
																	)
																)
															)}
														</div>
													))}
												</div>
											</div>
										))}
									</div>
								</div>
							)}
						</div>
					)
				}
				preview={
					reportCode === "RIS" ? (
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
					) : (
						<div>
							{!viewMode && (
								<div className="mb-3 flex items-center justify-end">
									<Button type="button" variant="outline" size="sm" onClick={() => logExport("PDF")}>
										PDF Preview
									</Button>
								</div>
							)}
							<div className={`rounded-md border bg-white p-6 ${viewMode ? "shadow-sm" : ""}`}>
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
											<th className="border bg-slate-50 p-2 text-left">Field</th>
											<th className="border bg-slate-50 p-2 text-left">Value</th>
										</tr>
									</thead>
									<tbody>
										{previewFields.map(field => (
											<tr key={`preview-${field.id}`}>
												<td className="border p-2 align-top font-medium">{field.label}</td>
												<td className="border p-2 align-top text-slate-700">
													{form[field.id] || "-"}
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
															className="border bg-gray-50 p-2 text-left"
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
																{row[field.id] || "-"}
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
