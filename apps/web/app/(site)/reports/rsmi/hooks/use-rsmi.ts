import { useMemo, useState } from "react"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import type { 
	RsmiBasicForm, 
	RsmiLine, 
	RsmiRecapLine, 
	RsmiCombinedDraft 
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
	totalIssuedQty: "0",
	totalIssuedValue: "0",
}

export const EMPTY_COMBINED_DRAFT: RsmiCombinedDraft = {
	risNo: "",
	responsibilityCenterCode: "",
	stockNo: "",
	item: "",
	unit: "",
	quantity: "0",
	unitCost: "0",
	uacsCode: "",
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
	const [activeTab, setActiveTab] = useState("basic")
	const [page, setPage] = useState(1)
	const [rsmiNo, setRsmiNo] = useState(generateRsmiNo(records.length + 1))
	const [basicForm, setBasicForm] = useState<RsmiBasicForm>({ ...EMPTY_BASIC_FORM })
	const [lines, setLines] = useState<RsmiLine[]>([])
	const [recapitulation, setRecapitulation] = useState<RsmiRecapLine[]>([])
	const [combinedDraft, setCombinedDraft] = useState<RsmiCombinedDraft>({ ...EMPTY_COMBINED_DRAFT })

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
		setCombinedDraft({ ...EMPTY_COMBINED_DRAFT })
		setRsmiNo(generateRsmiNo(records.length + 2))
		setActiveTab("basic")
	}

	const handleCreateRsmi = () => {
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
		setIsCreateOpen(false)
		resetForm()
	}

	const handleAddCombined = () => {
		const amount = (Number(combinedDraft.quantity) * Number(combinedDraft.unitCost)).toString()
		const lineId = crypto.randomUUID()
		
		const newLine: RsmiLine = {
			id: lineId,
			risNo: combinedDraft.risNo,
			responsibilityCenterCode: combinedDraft.responsibilityCenterCode,
			stockNo: combinedDraft.stockNo,
			item: combinedDraft.item,
			unit: combinedDraft.unit,
			quantityIssued: combinedDraft.quantity,
			unitCost: combinedDraft.unitCost,
			amount: amount,
		}

		const newRecap: RsmiRecapLine = {
			id: lineId,
			stockNo: combinedDraft.stockNo,
			quantity: combinedDraft.quantity,
			unitCost: combinedDraft.unitCost,
			totalCost: amount,
			uacsCode: combinedDraft.uacsCode,
		}

		setLines([...lines, newLine])
		setRecapitulation([...recapitulation, newRecap])
		setCombinedDraft({ ...EMPTY_COMBINED_DRAFT })
	}

	const handleView = (record: RsmiRecord) => {
		console.log("Viewing record:", record)
	}

	const handleEdit = (record: RsmiRecord) => {
		console.log("Editing record:", record)
	}

	const handleDelete = (record: RsmiRecord) => {
		setRecords(records.filter(r => r.id !== record.id))
	}

	const handleApprove = (record: RsmiRecord) => {
		setRecords(records.map(r => r.id === record.id ? { ...r, status: "Approved" } : r))
	}

	const handleSubmit = (record: RsmiRecord) => {
		setRecords(records.map(r => r.id === record.id ? { ...r, status: "Submitted" } : r))
	}

	const handleExport = (record: RsmiRecord) => {
		console.log("Exporting record PDF:", record)
		// Usually this would trigger a PDF generation or CSV download
	}

	const handleExportXlsx = (record: RsmiRecord) => {
		console.log("Exporting record XLSX:", record)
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
		combinedDraft,
		setCombinedDraft,
		summary,
		filteredRecords,
		pageSize,
		paginatedRecords,
		handleCreateRsmi,
		resetForm,
		handleAddCombined,
		handleView,
		handleEdit,
		handleDelete,
		handleApprove,
		handleSubmit,
		handleExport,
		handleExportXlsx
	}
}
