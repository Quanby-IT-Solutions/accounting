"use client"

import { useMemo } from "react"

import {
	GamReportWorkbench,
	type GamField,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { useItemsQuery } from "@/features/gam/items/api/use-items"
import {
	stockCardApiToGamRow,
	useCreateStockCardMutation,
	useDeleteStockCardMutation,
	useStockCardsQuery,
	useUpdateStockCardMutation,
} from "@/features/gam/stock-cards/api/use-stock-cards"

export default function Page() {
	const { data: stockCardRows = [], isLoading, isFetching } = useStockCardsQuery()
	const { data: items = [] } = useItemsQuery()
	const createMutation = useCreateStockCardMutation()
	const updateMutation = useUpdateStockCardMutation()
	const deleteMutation = useDeleteStockCardMutation()

	const rows = useMemo(() => stockCardRows.map(stockCardApiToGamRow), [stockCardRows])
	const config = newReportConfigs["stock-card"]

	const itemByStockNo = useMemo(
		() => new Map(items.map(item => [item.stockNo, item] as const)),
		[items]
	)

	const fields = useMemo<GamField[]>(() => {
		const itemOptions = Array.from(
			new Set([
				...items.map(item => item.stockNo),
				...stockCardRows
					.map(row => row.itemCode)
					.filter((itemCode): itemCode is string => itemCode.trim().length > 0),
			])
		)
		return config.fields.map(field => {
			if (field.id !== "itemCode") return field
			return {
				...field,
				type: "select",
				label: "Linked Inventory Item",
				options: itemOptions,
				placeholder: "Select inventory item",
			}
		})
	}, [config.fields, items, stockCardRows])

	const idByStockCardNo = useMemo(
		() =>
			new Map(
				stockCardRows
					.filter(row => typeof row.stockCardNo === "string" && row.stockCardNo.trim().length > 0)
					.map(row => [row.stockCardNo, row.id] as const)
			),
		[stockCardRows]
	)

	const resolveDbId = (stockCardNo: string) => {
		const dbId = idByStockCardNo.get(stockCardNo)
		if (typeof dbId !== "number") {
			throw new Error(`Stock Card record "${stockCardNo}" was not found.`)
		}
		return dbId
	}

	const handleCreate = async (data: {
		values: Record<string, string>
		status?: GamStatus
	}): Promise<boolean> => {
		await createMutation.mutateAsync(data)
		return true
	}

	const handleUpdate = async (
		id: string,
		data: { values: Record<string, string>; status?: GamStatus }
	): Promise<boolean> => {
		const dbId = resolveDbId(id)
		await updateMutation.mutateAsync({ id: dbId, values: data.values, status: data.status })
		return true
	}

	const handleDelete = async (id: string): Promise<void> => {
		const dbId = resolveDbId(id)
		await deleteMutation.mutateAsync(dbId)
	}

	const handleStatusChange = async (
		id: string,
		status: GamStatus
	): Promise<void> => {
		const dbId = resolveDbId(id)
		const row = rows.find(candidate => candidate.id === id)
		if (!row) {
			throw new Error(`Stock Card record "${id}" was not found.`)
		}
		await updateMutation.mutateAsync({ id: dbId, values: row.values, status })
	}

	const handleFieldChange = ({
		fieldId,
		value,
	}: {
		fieldId: string
		value: string
	}) => {
		if (fieldId !== "itemCode") return
		const selectedItem = itemByStockNo.get(value)
		if (!selectedItem) return
		return {
			itemName: selectedItem.description,
		}
	}

	return (
		<GamReportWorkbench
			title={config.title}
			description={config.description}
			reportCode={config.reportCode}
			moduleKey={config.moduleKey}
			regulatoryBasis={config.regulatoryBasis}
			story={config.story}
			acceptanceChecks={config.acceptanceChecks}
			fields={fields}
			rows={rows}
			isLoading={isLoading || isFetching}
			onCreate={handleCreate}
			onUpdate={handleUpdate}
			onDelete={handleDelete}
			onStatusChange={handleStatusChange}
			onFieldChange={handleFieldChange}
			onGenerateId={(index: number) => `SC-2026-${String(index).padStart(4, "0")}`}
		/>
	)
}
