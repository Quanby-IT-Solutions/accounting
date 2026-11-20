import { useEffect, useMemo, useRef, useState } from "react"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"

import type {
	RsmiBasicForm,
	RsmiLine,
	RsmiRecapLine,
	RsmiRecord,
	RsmiStatus,
} from "../components/rsmi-types"
import {
	rsmiApi,
	type BackendRsmiLine,
	type BackendRsmiRecapAccountingRow,
	type BackendRsmiRecapSupplyRow,
} from "./use-rsmi-api"
import { exportRsmiPdf, exportRsmiXlsx } from "./use-rsmi-export"
import { generateRsmiNo, useRsmiForm } from "./use-rsmi-form"

export type { RsmiRecord, RsmiStatus }

const INITIAL_RSMI_RECORDS: RsmiRecord[] = []

function toStatus(value: string | null | undefined): RsmiStatus {
	if (value === "Approved" || value === "Submitted" || value === "Draft") return value
	return "Draft"
}

function formatNumeric(value: number) {
	if (!Number.isFinite(value)) return "0"
	return value.toFixed(2)
}

function computeTotals(lines: RsmiLine[]) {
	const totalIssuedQty = lines.reduce((sum, line) => sum + Number(line.quantityIssued || 0), 0)
	const totalIssuedValue = lines.reduce((sum, line) => sum + Number(line.amount || 0), 0)
	return {
		totalIssuedQty: formatNumeric(totalIssuedQty),
		totalIssuedValue: formatNumeric(totalIssuedValue),
	}
}

type RsmiPayloadForm = Pick<
	RsmiBasicForm,
	| "rsmiNo"
	| "entityName"
	| "fundCluster"
	| "serialNo"
	| "reportDate"
	| "supplyCustodianName"
	| "accountingStaffName"
>

function buildBackendPayload(basicForm: RsmiPayloadForm, lines: RsmiLine[], status: RsmiStatus) {
	const totals = computeTotals(lines)
	return {
		rsmiNo: basicForm.rsmiNo,
		entityName: basicForm.entityName,
		fundCluster: basicForm.fundCluster,
		serialNo: basicForm.serialNo,
		reportDate: basicForm.reportDate ? new Date(basicForm.reportDate).toISOString() : null,
		totalIssuedQty: totals.totalIssuedQty,
		totalIssuedValue: totals.totalIssuedValue,
		supplyCustodianName: basicForm.supplyCustodianName || null,
		accountingStaffName: basicForm.accountingStaffName || null,
		status,
	}
}

function mapBackendLinesToLocal(rows: BackendRsmiLine[]): RsmiLine[] {
	return [...rows]
		.sort((a, b) => a.lineNo - b.lineNo)
		.map(row => ({
			id: crypto.randomUUID(),
			risNo: row.risNo ?? "",
			responsibilityCenterCode: row.responsibilityCenterCode ?? "",
			stockNo: row.stockNo ?? "",
			item: row.item ?? "",
			unit: row.unit ?? "",
			quantityIssued: row.quantityIssued ?? "0",
			unitCost: row.unitCost ?? "0",
			amount: row.amount ?? "0",
		}))
}

function mapBackendRecapsToLocal(
	supplyRows: BackendRsmiRecapSupplyRow[],
	accountingRows: BackendRsmiRecapAccountingRow[],
	localLines: RsmiLine[]
): RsmiRecapLine[] {
	const byLineNo = new Map(accountingRows.map(row => [row.lineNo, row]))
	return [...supplyRows]
		.sort((a, b) => a.lineNo - b.lineNo)
		.map(supply => {
			const accounting = byLineNo.get(supply.lineNo)
			const lineId = localLines[supply.lineNo - 1]?.id
			return {
				id: crypto.randomUUID(),
				stockNo: supply.stockNo ?? "",
				quantity: supply.quantity ?? "0",
				unitCost: accounting?.unitCost ?? "0",
				totalCost: accounting?.totalCost ?? "0",
				uacsCode: accounting?.uacsObjectCode ?? "",
				lineId,
			}
		})
}

async function syncBackendChildren(
	rsmiId: number,
	lines: RsmiLine[],
	recapitulation: RsmiRecapLine[]
) {
	const [existingLines, existingSupplyRows, existingAccountingRows] = await Promise.all([
		rsmiApi.lines.list(rsmiId),
		rsmiApi.recapSupply.list(rsmiId),
		rsmiApi.recapAccounting.list(rsmiId),
	])

	await Promise.all([
		...existingLines.map(row => rsmiApi.lines.delete(rsmiId, row.id)),
		...existingSupplyRows.map(row => rsmiApi.recapSupply.delete(rsmiId, row.id)),
		...existingAccountingRows.map(row => rsmiApi.recapAccounting.delete(rsmiId, row.id)),
	])

	await Promise.all(
		lines.map((line, index) =>
			rsmiApi.lines.create(rsmiId, {
				lineNo: index + 1,
				risNo: line.risNo,
				responsibilityCenterCode: line.responsibilityCenterCode,
				stockNo: line.stockNo,
				item: line.item,
				unit: line.unit,
				quantityIssued: line.quantityIssued,
				unitCost: line.unitCost,
				amount: line.amount,
			})
		)
	)

	await Promise.all(
		recapitulation.map((recap, index) => {
			const lineIndex = lines.findIndex(l => l.id === recap.lineId)
			const lineNo = lineIndex !== -1 ? lineIndex + 1 : index + 1
			return rsmiApi.recapSupply.create(rsmiId, {
				lineNo,
				stockNo: recap.stockNo,
				quantity: recap.quantity,
			})
		})
	)

	await Promise.all(
		recapitulation.map((recap, index) => {
			const lineIndex = lines.findIndex(l => l.id === recap.lineId)
			const lineNo = lineIndex !== -1 ? lineIndex + 1 : index + 1
			return rsmiApi.recapAccounting.create(rsmiId, {
				lineNo,
				unitCost: recap.unitCost,
				totalCost: recap.totalCost,
				uacsObjectCode: recap.uacsCode,
			})
		})
	)
}

async function hydrateRecordChildren(record: RsmiRecord): Promise<RsmiRecord> {
	if (!record.backendId) return record
	const [backendLines, supplyRows, accountingRows] = await Promise.all([
		rsmiApi.lines.list(record.backendId),
		rsmiApi.recapSupply.list(record.backendId),
		rsmiApi.recapAccounting.list(record.backendId),
	])
	const localLines = mapBackendLinesToLocal(backendLines)
	return {
		...record,
		lines: localLines,
		recapitulation: mapBackendRecapsToLocal(supplyRows, accountingRows, localLines),
	}
}

export function useRsmi() {
	const [records, setRecords] = useState<RsmiRecord[]>(INITIAL_RSMI_RECORDS)
	const [isHydrating, setIsHydrating] = useState(true)
	const [loadError, setLoadError] = useState<string | null>(null)

	const hasLinkedBackendRef = useRef(false)
	const isSavingRef = useRef(false)
	const [isSubmitting, setIsSubmitting] = useState(false)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RsmiStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isPreviewOpen, setIsPreviewOpen] = useState(false)
	const [selectedRecord, setSelectedRecord] = useState<RsmiRecord | null>(null)
	const [page, setPage] = useState(1)
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1), {
		enabled: !isCreateOpen && !isPreviewOpen && !isSubmitting,
	})

	const form = useRsmiForm(generateRsmiNo(records.length + 1))
	const resetForm = () => form.resetForm(generateRsmiNo(records.length + 1))

	useEffect(() => {
		let cancelled = false
		void (async () => {
			try {
				setLoadError(null)
				const backendRows = await rsmiApi.list()
				const hydratedRecords = backendRows.map(backend => ({
					id: String(backend.id),
					backendId: backend.id,
					rsmiNo: backend.rsmiNo,
					entityName: backend.entityName || "",
					fundCluster: backend.fundCluster || "",
					serialNo: backend.serialNo || "",
					reportDate: backend.reportDate || "",
					supplyCustodianName: backend.supplyCustodianName || "",
					accountingStaffName: backend.accountingStaffName || "",
					totalIssuedQty: backend.totalIssuedQty || "0",
					totalIssuedValue: backend.totalIssuedValue || "0",
					status: toStatus(backend.status),
					createdAt: backend.createdAt || new Date().toISOString(),
					lines: [],
					recapitulation: [],
				}))
				if (!cancelled && !isSavingRef.current) setRecords(hydratedRecords)
			} catch (error) {
				console.error("Failed to load RSMI records from backend", error)
				if (!cancelled)
					setLoadError(
						getApiErrorMessage(error, "Unable to load RSMI records. Please refresh and try again.")
					)
			} finally {
				if (!cancelled) setIsHydrating(false)
			}
		})()
		return () => {
			cancelled = true
		}
	}, [realtimeRevision])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchesSearch =
				record.rsmiNo.toLowerCase().includes(search.toLowerCase()) ||
				record.entityName.toLowerCase().includes(search.toLowerCase())
			const matchesStatus = statusFilter === "All" || record.status === statusFilter
			return matchesSearch && matchesStatus
		})
	}, [records, search, statusFilter])

	const pageSize = 10
	const paginatedRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)

	const summary = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
		}
	}, [records])

	const persistRsmi = async (targetStatus: RsmiStatus) => {
		if (isSavingRef.current) return
		isSavingRef.current = true
		setIsSubmitting(true)

		const formWithNo: RsmiBasicForm = {
			...form.basicForm,
			rsmiNo: form.rsmiNo || generateRsmiNo(records.length + 1),
		}
		const backendPayload = buildBackendPayload(formWithNo, form.lines, targetStatus)

		try {
			if (selectedRecord) {
				const saved = selectedRecord.backendId
					? await rsmiApi.update(selectedRecord.backendId, backendPayload)
					: await rsmiApi.create(backendPayload)
				await syncBackendChildren(saved.id, form.lines, form.recapitulation)

				const updatedRecords: RsmiRecord[] = records.map(r =>
					r.id === selectedRecord.id
						? {
								...r,
								...formWithNo,
								...computeTotals(form.lines),
								lines: form.lines,
								recapitulation: form.recapitulation,
								backendId: saved.id,
								status: targetStatus,
							}
						: r
				)
				setRecords(updatedRecords)
			} else {
				const created = await rsmiApi.create(backendPayload)
				await syncBackendChildren(created.id, form.lines, form.recapitulation)
				const totals = computeTotals(form.lines)

				const newRecord: RsmiRecord = {
					...formWithNo,
					...totals,
					id: String(created.id),
					backendId: created.id,
					lines: form.lines,
					recapitulation: form.recapitulation,
					status: targetStatus,
					createdAt: created.createdAt || new Date().toISOString(),
				}
				setRecords([...records, newRecord])
			}
			setIsCreateOpen(false)
			resetForm()
			setSelectedRecord(null)
		} catch (error) {
			console.error("Failed to save RSMI to backend", error)
			throw error instanceof Error ? error : new Error("Failed to save RSMI.")
		} finally {
			isSavingRef.current = false
			setIsSubmitting(false)
		}
	}

	const handleCreateRsmi = async () => {
		await persistRsmi("Submitted")
	}

	const handleSaveDraftRsmi = async () => {
		await persistRsmi("Draft")
	}

	const handleView = async (record: RsmiRecord) => {
		setIsPreviewOpen(true)
		try {
			const hydrated = await hydrateRecordChildren(record)
			setSelectedRecord(hydrated)
			setRecords(records.map(r => (r.id === hydrated.id ? hydrated : r)))
		} catch (error) {
			console.error("Failed to load RSMI child rows", error)
			setSelectedRecord(record)
			throw error instanceof Error ? error : new Error("Failed to load RSMI details.")
		}
	}

	const handleEdit = async (record: RsmiRecord) => {
		let editable = record
		try {
			editable = await hydrateRecordChildren(record)
			setRecords(records.map(r => (r.id === editable.id ? editable : r)))
		} catch (error) {
			console.error("Failed to load RSMI child rows for edit", error)
			throw error instanceof Error ? error : new Error("Failed to prepare RSMI record for editing.")
		}
		setSelectedRecord(editable)
		form.loadRecord(editable)
		setIsCreateOpen(true)
	}

	const handleDelete = async (record: RsmiRecord) => {
		try {
			if (record.backendId) {
				await rsmiApi.delete(record.backendId)
			}
			setRecords(records.filter(r => r.id !== record.id))
		} catch (error) {
			console.error("Failed to delete backend RSMI header", error)
			throw error instanceof Error ? error : new Error("Failed to delete RSMI.")
		}
	}

	const handleApprove = async (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord || !targetRecord.backendId) return
		try {
			await rsmiApi.update(
				targetRecord.backendId,
				buildBackendPayload(
					{
						rsmiNo: targetRecord.rsmiNo,
						entityName: targetRecord.entityName,
						fundCluster: targetRecord.fundCluster,
						serialNo: targetRecord.serialNo,
						reportDate: targetRecord.reportDate,
						supplyCustodianName: targetRecord.supplyCustodianName || "",
						accountingStaffName: targetRecord.accountingStaffName || "",
					},
					targetRecord.lines,
					"Approved"
				)
			)
			setRecords(records.map(r => (r.id === targetRecord.id ? { ...r, status: "Approved" } : r)))
			if (selectedRecord && selectedRecord.id === targetRecord.id) {
				setSelectedRecord({ ...selectedRecord, status: "Approved" })
			}
		} catch (error) {
			console.error("Failed to approve backend RSMI", error)
			throw error instanceof Error ? error : new Error("Failed to approve RSMI.")
		}
	}

	const handleSubmit = async (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord || !targetRecord.backendId) return
		try {
			await rsmiApi.update(
				targetRecord.backendId,
				buildBackendPayload(
					{
						rsmiNo: targetRecord.rsmiNo,
						entityName: targetRecord.entityName,
						fundCluster: targetRecord.fundCluster,
						serialNo: targetRecord.serialNo,
						reportDate: targetRecord.reportDate,
						supplyCustodianName: targetRecord.supplyCustodianName || "",
						accountingStaffName: targetRecord.accountingStaffName || "",
					},
					targetRecord.lines,
					"Submitted"
				)
			)
			setRecords(records.map(r => (r.id === targetRecord.id ? { ...r, status: "Submitted" } : r)))
			if (selectedRecord && selectedRecord.id === targetRecord.id) {
				setSelectedRecord({ ...selectedRecord, status: "Submitted" })
			}
		} catch (error) {
			console.error("Failed to submit backend RSMI", error)
			throw error instanceof Error ? error : new Error("Failed to submit RSMI.")
		}
	}

	const handleExport = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		exportRsmiPdf(targetRecord)
	}

	const handleExportXlsx = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		exportRsmiXlsx(targetRecord)
	}

	return {
		records,
		isHydrating,
		loadError,
		search,
		setSearch,
		statusFilter,
		setStatusFilter,
		isSubmitting,
		isCreateOpen,
		setIsCreateOpen,
		isPreviewOpen,
		setIsPreviewOpen,
		selectedRecord,
		setSelectedRecord,
		page,
		setPage,
		summary,
		filteredRecords,
		pageSize,
		paginatedRecords,
		...form,
		resetForm,
		handleCreateRsmi,
		handleSaveDraftRsmi,
		handleView,
		handleEdit,
		handleDelete,
		handleApprove,
		handleSubmit,
		handleExport,
		handleExportXlsx,
	}
}
