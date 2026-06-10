import { useState } from "react"

import type {
	RsmiBasicForm,
	RsmiLine,
	RsmiLineDraft,
	RsmiRecapLine,
	RsmiRecapLineDraft,
	RsmiRecord,
} from "../components/rsmi-types"

export const generateRsmiNo = (index: number) => `RSMI-2026-03-${String(index).padStart(3, "0")}`

export const EMPTY_BASIC_FORM: RsmiBasicForm = {
	rsmiNo: "",
	entityName: "",
	fundCluster: "",
	serialNo: "",
	reportDate: new Date().toISOString().split("T")[0]!,
	supplyCustodianName: "",
	accountingStaffName: "",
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

export function useRsmiForm(initialRsmiNo: string) {
	const [activeTab, setActiveTab] = useState("basic")
	const [rsmiNo, setRsmiNo] = useState(initialRsmiNo)
	const [basicForm, setBasicForm] = useState<RsmiBasicForm>({ ...EMPTY_BASIC_FORM })
	const [lines, setLines] = useState<RsmiLine[]>([])
	const [recapitulation, setRecapitulation] = useState<RsmiRecapLine[]>([])
	const [lineDraft, setLineDraft] = useState<RsmiLineDraft>({ ...EMPTY_LINE_DRAFT })
	const [recapDraft, setRecapDraft] = useState<RsmiRecapLineDraft>({ ...EMPTY_RECAP_DRAFT })
	const [editingLineId, setEditingLineId] = useState<string | null>(null)

	const resetForm = (nextRsmiNo: string) => {
		setBasicForm({ ...EMPTY_BASIC_FORM })
		setLines([])
		setRecapitulation([])
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setRecapDraft({ ...EMPTY_RECAP_DRAFT })
		setRsmiNo(nextRsmiNo)
		setActiveTab("basic")
		setEditingLineId(null)
	}

	const handleAddLine = () => {
		const amount = (Number(lineDraft.quantityIssued) * Number(lineDraft.unitCost)).toString()
		let targetLineId = editingLineId

		if (editingLineId) {
			setLines(prev =>
				prev.map(line => (line.id === editingLineId ? { ...line, ...lineDraft, amount } : line))
			)
			setEditingLineId(null)
		} else {
			const newLineId = crypto.randomUUID()
			targetLineId = newLineId
			const newLine: RsmiLine = {
				id: newLineId,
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
		}

		// Automatically link recapitulation if it exists in draft
		if ((recapDraft.stockNo && recapDraft.stockNo.trim() !== "") || recapDraft.quantity !== "0") {
			const totalCost = (Number(recapDraft.quantity) * Number(recapDraft.unitCost)).toString()

			setRecapitulation(prev => {
				const existingRecap = prev.find(r => r.lineId === targetLineId)
				if (existingRecap) {
					return prev.map(r => (r.lineId === targetLineId ? { ...r, ...recapDraft, totalCost } : r))
				} else {
					return [
						...prev,
						{
							id: crypto.randomUUID(),
							stockNo: recapDraft.stockNo,
							quantity: recapDraft.quantity,
							unitCost: recapDraft.unitCost,
							totalCost,
							uacsCode: recapDraft.uacsCode,
							lineId: targetLineId ?? undefined,
						},
					]
				}
			})
			setRecapDraft({ ...EMPTY_RECAP_DRAFT })
		}

		setLineDraft({ ...EMPTY_LINE_DRAFT })
	}

	const handleAddRecap = () => {
		const totalCost = (Number(recapDraft.quantity) * Number(recapDraft.unitCost)).toString()
		const lineIdForRecap = editingLineId || lines[lines.length - 1]?.id

		if (lineIdForRecap) {
			setRecapitulation(prev => {
				const existingRecap = prev.find(r => r.lineId === lineIdForRecap)
				if (existingRecap) {
					return prev.map(r =>
						r.lineId === lineIdForRecap ? { ...r, ...recapDraft, totalCost } : r
					)
				} else {
					return [
						...prev,
						{
							id: crypto.randomUUID(),
							stockNo: recapDraft.stockNo,
							quantity: recapDraft.quantity,
							unitCost: recapDraft.unitCost,
							totalCost,
							uacsCode: recapDraft.uacsCode,
							lineId: lineIdForRecap,
						},
					]
				}
			})
		} else {
			const newRecap: RsmiRecapLine = {
				id: crypto.randomUUID(),
				stockNo: recapDraft.stockNo,
				quantity: recapDraft.quantity,
				unitCost: recapDraft.unitCost,
				totalCost,
				uacsCode: recapDraft.uacsCode,
			}
			setRecapitulation(prev => [...prev, newRecap])
		}
		setRecapDraft({ ...EMPTY_RECAP_DRAFT })
	}

	const handleEditLine = (id: string, index: number) => {
		const line = lines.find(l => l.id === id)
		if (!line) return

		setEditingLineId(id)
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

		const recap = recapitulation.find(r => r.lineId === id) || recapitulation[index]
		if (recap) {
			setRecapDraft({
				stockNo: recap.stockNo,
				quantity: recap.quantity,
				unitCost: recap.unitCost,
				totalCost: recap.totalCost,
				uacsCode: recap.uacsCode,
			})
		} else {
			setRecapDraft({ ...EMPTY_RECAP_DRAFT })
		}

		setActiveTab("items")
	}

	const loadRecord = (record: RsmiRecord) => {
		setActiveTab("basic")
		setEditingLineId(null)
		setLineDraft({ ...EMPTY_LINE_DRAFT })
		setRecapDraft({ ...EMPTY_RECAP_DRAFT })

		setBasicForm({
			rsmiNo: record.rsmiNo,
			entityName: record.entityName,
			fundCluster: record.fundCluster,
			serialNo: record.serialNo,
			reportDate: record.reportDate,
			supplyCustodianName: record.supplyCustodianName ?? record.supplyCustodian ?? "",
			accountingStaffName: record.accountingStaffName ?? record.designatedAccountingStaff ?? "",
			totalIssuedQty: record.totalIssuedQty,
			totalIssuedValue: record.totalIssuedValue,
		})
		setLines(record.lines)
		setRecapitulation(record.recapitulation)
		setRsmiNo(record.rsmiNo)
	}

	return {
		activeTab,
		setActiveTab,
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
		resetForm,
		handleAddLine,
		handleAddRecap,
		handleEditLine,
		loadRecord,
		editingLineId,
	}
}
