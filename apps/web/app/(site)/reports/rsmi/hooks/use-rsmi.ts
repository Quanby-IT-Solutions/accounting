import { useMemo, useState } from "react"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import type { 
	RsmiBasicForm, 
	RsmiLine, 
	RsmiRecapLine, 
	RsmiLineDraft,
	RsmiRecapLineDraft 
} from "../components/rsmi-types"

export type RsmiStatus = "Draft" | "Submitted" | "Approved"

export type RsmiRecord = RsmiBasicForm & {
	id: string
	lines: RsmiLine[]
	recapitulation: RsmiRecapLine[]
	status: RsmiStatus
	createdAt: string
}

export function generateRsmiNo(index: number) {
	return `RSMI-2026-03-${String(index).padStart(3, "0")}`
}

export const EMPTY_BASIC_FORM: RsmiBasicForm = {
	rsmiNo: "",
	entityName: "General Services",
	fundCluster: "Regular Agency Fund",
	serialNo: "",
	reportDate: new Date().toISOString().split("T")[0]!,
	supplyCustodian: "",
	designatedAccountingStaff: "",
	totalIssuedQty: "0",
	totalIssuedValue: "0",
}

export const EMPTY_LINE_DRAFT: RsmiLineDraft = {
	risNo: "",
	responsibilityCenterCode: "",
	stockNo: "",
	item: "",
	unit: "",
	quantityIssued: "0",
	unitCost: "0",
	amount: "0",
}

export const EMPTY_RECAP_DRAFT: RsmiRecapLineDraft = {
	stockNo: "",
	quantity: "0",
	uacsCode: "",
	unitCost: "0",
	totalCost: "0",
}

export function useRsmi() {
	const { value: records, setValue: setRecords, isHydrating } = useGamCollectionState<RsmiRecord[]>({
		moduleKey: "reports-rsmi",
		collectionKey: "records",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<RsmiStatus | "All">("All")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [isPreviewOpen, setIsPreviewOpen] = useState(false)
	const [selectedRecord, setSelectedRecord] = useState<RsmiRecord | null>(null)
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [rsmiNo, setRsmiNo] = useState(generateRsmiNo(records.length + 1))
	const [basicForm, setBasicForm] = useState<RsmiBasicForm>({ ...EMPTY_BASIC_FORM })
	const [lines, setLines] = useState<RsmiLine[]>([])
	const [recapitulation, setRecapitulation] = useState<RsmiRecapLine[]>([])
	const [lineDraft, setLineDraft] = useState<RsmiLineDraft>({ ...EMPTY_LINE_DRAFT })
	const [recapDraft, setRecapDraft] = useState<RsmiRecapLineDraft>({ ...EMPTY_RECAP_DRAFT })

	const summary = useMemo(() => {
		return {
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			approved: records.filter(r => r.status === "Approved").length,
		}
	}, [records])

	const filteredRecords = useMemo(() => {
		return records.filter(record => {
			const matchesSearch = record.rsmiNo.toLowerCase().includes(search.toLowerCase()) || 
								 record.entityName.toLowerCase().includes(search.toLowerCase())
			const matchesStatus = statusFilter === "All" || record.status === statusFilter
			return matchesSearch && matchesStatus
		})
	}, [records, search, statusFilter])

	const pageSize = 10
	const paginatedRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)

	const resetForm = () => {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setLines([])
		setRecapitulation([])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setRecapDraft({ ...EMPTY_RECAP_DRAFT })
		setRsmiNo(generateRsmiNo(records.length + 2))
		setActiveTab("basic")
	}

	const handleCreateRsmi = () => {
		if (selectedRecord) {
			// Update existing record
			const updatedRecords: RsmiRecord[] = records.map(r => 
				r.id === selectedRecord.id 
					? { ...r, ...basicForm, lines, recapitulation, rsmiNo, status: "Submitted" as const } 
					: r
			)
			setRecords(updatedRecords)
		} else {
			// Create new record
			const newRecord: RsmiRecord = {
				...basicForm,
				id: crypto.randomUUID(),
				rsmiNo: rsmiNo,
				lines: lines,
				recapitulation: recapitulation,
				status: "Submitted",
				createdAt: new Date().toISOString(),
			}
			setRecords([...records, newRecord])
		}
		setIsCreateOpen(false)
		resetForm()
	}

	const handleAddLine = () => {
		const amount = (Number(lineDraft.quantityIssued) * Number(lineDraft.unitCost)).toString()

		const newLine: RsmiLine = {
			id: crypto.randomUUID(),
			risNo: lineDraft.risNo,
			responsibilityCenterCode: lineDraft.responsibilityCenterCode,
			stockNo: lineDraft.stockNo,
			item: lineDraft.item,
			unit: lineDraft.unit,
			quantityIssued: lineDraft.quantityIssued,
			unitCost: lineDraft.unitCost,
			amount,
		}

		setLines([...lines, newLine])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
	}

	const handleAddRecap = () => {
		const totalCost = (Number(recapDraft.quantity) * Number(recapDraft.unitCost)).toString()

		const newRecap: RsmiRecapLine = {
			id: crypto.randomUUID(),
			stockNo: recapDraft.stockNo,
			quantity: recapDraft.quantity,
			unitCost: recapDraft.unitCost,
			totalCost,
			uacsCode: recapDraft.uacsCode,
		}

		setRecapitulation([...recapitulation, newRecap])
		setRecapDraft({ ...EMPTY_RECAP_DRAFT })
	}

	const handleEditLine = (id: string, index: number) => {
		const line = lines.find(l => l.id === id)
		if (!line) return

		setLineDraft({
			risNo: line.risNo,
			responsibilityCenterCode: line.responsibilityCenterCode,
			stockNo: line.stockNo,
			item: line.item,
			unit: line.unit,
			quantityIssued: line.quantityIssued,
			unitCost: line.unitCost,
			amount: line.amount,
		})

		const recap = recapitulation[index]
		if (recap) {
			setRecapDraft({
				stockNo: recap.stockNo,
				quantity: recap.quantity,
				unitCost: recap.unitCost,
				totalCost: recap.totalCost,
				uacsCode: recap.uacsCode,
			})
			setRecapitulation(recapitulation.filter((_, i) => i !== index))
		}

		setLines(lines.filter(l => l.id !== id))
		setActiveTab("items")
	}

	const handleView = (record: RsmiRecord) => {
		setSelectedRecord(record)
		setIsPreviewOpen(true)
	}

	const handleEdit = (record: RsmiRecord) => {
		setSelectedRecord(record)
		setBasicForm({
			rsmiNo: record.rsmiNo,
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			serialNo: record.serialNo,
			reportDate: record.reportDate,
			supplyCustodian: record.supplyCustodian ?? "",
			designatedAccountingStaff: record.designatedAccountingStaff ?? "",
			totalIssuedQty: record.totalIssuedQty,
			totalIssuedValue: record.totalIssuedValue,
		})
		setLines(record.lines)
		setRecapitulation(record.recapitulation)
		setRsmiNo(record.rsmiNo)
		setIsCreateOpen(true)
	}

	const handleDelete = (record: RsmiRecord) => {
		setRecords(records.filter(r => r.id !== record.id))
	}

	const handleApprove = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		setRecords(records.map(r => r.id === targetRecord.id ? { ...r, status: "Approved" } : r))
		if (selectedRecord && selectedRecord.id === targetRecord.id) {
			setSelectedRecord({ ...selectedRecord, status: "Approved" })
		}
	}

	const handleSubmit = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		setRecords(records.map(r => r.id === targetRecord.id ? { ...r, status: "Submitted" } : r))
		if (selectedRecord && selectedRecord.id === targetRecord.id) {
			setSelectedRecord({ ...selectedRecord, status: "Submitted" })
		}
	}

	const handleExport = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		console.log("Exporting record PDF:", targetRecord)
	}

	const handleExportXlsx = (record: RsmiRecord | null = null) => {
		const targetRecord = record || selectedRecord
		if (!targetRecord) return
		console.log("Exporting record XLSX:", targetRecord)
	}

	return {
		records,
		isHydrating,
		search,
		setSearch,
		statusFilter,
		setStatusFilter,
		isCreateOpen,
		setIsCreateOpen,
		isPreviewOpen,
		setIsPreviewOpen,
		selectedRecord,
		setSelectedRecord,
		activeTab,
		setActiveTab,
		page,
		setPage,
		rsmiNo,
		setRsmiNo,
		basicForm,
		setBasicForm,
		lines,
		setLines,
		recapitulation,
		setRecapitulation,
		lineDraft,
		setLineDraft,
		recapDraft,
		setRecapDraft,
		summary,
		filteredRecords,
		pageSize,
		paginatedRecords,
		handleCreateRsmi,
		resetForm,
		handleAddLine,
		handleAddRecap,
		handleEditLine,
		handleView,
		handleEdit,
		handleDelete,
		handleApprove,
		handleSubmit,
		handleExport,
		handleExportXlsx
	}
}
