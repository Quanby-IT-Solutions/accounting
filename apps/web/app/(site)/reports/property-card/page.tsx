"use client"

import { useMemo } from "react"

import { GamReportWorkbench, type GamField, type GamStatus, type GamRow, type GamTableField } from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { useItemsQuery } from "@/features/gam/items/api/use-items"
import {
	usePropertyCardsQuery,
	useCreatePropertyCardMutation,
	useUpdatePropertyCardMutation,
	useDeletePropertyCardMutation,
	useUpdatePropertyCardStatusMutation,
	useExportPropertyCardMutation,
} from "@/features/gam/property-card/api/use-property-card"

export default function Page() {
	const { data: rows = [], isLoading, isFetching } = usePropertyCardsQuery()
	const { data: items = [] } = useItemsQuery()
	const createMutation = useCreatePropertyCardMutation()
	const updateMutation = useUpdatePropertyCardMutation()
	const deleteMutation = useDeletePropertyCardMutation()
	const statusMutation = useUpdatePropertyCardStatusMutation()
	const exportMutation = useExportPropertyCardMutation()
	const config = newReportConfigs["property-card"]

	const itemByStockNo = useMemo(
		() => new Map(items.map(item => [item.stockNo, item] as const)),
		[items]
	)

	const fields = useMemo<GamField[]>(() => {
		const itemOptions = Array.from(
			new Set([
				...items.map(item => item.stockNo),
				...rows
					.map(row => row.values.propertyNumber ?? "")
					.filter((propertyNo): propertyNo is string => propertyNo.trim().length > 0),
			])
		)
		return config.fields.map(field => {
			if (field.id !== "propertyNumber") return field
			return {
				...field,
				type: "select",
				label: "Linked Inventory Item",
				options: itemOptions,
				placeholder: "Select inventory item",
			}
		})
	}, [config.fields, items, rows])

	const workbenchRows = useMemo<GamRow[]>(
		() =>
			rows.map(row => ({
				...row,
				status: (row.status ?? "Draft") as GamStatus,
			})),
		[rows]
	)

	const handleCreate = async (data: {
		values: Record<string, string>
		tableRows?: Record<string, string>[]
	}): Promise<boolean> => {
		await createMutation.mutateAsync(data)
		return true
	}

	const handleUpdate = async (
		id: string,
		data: { values: Record<string, string>; tableRows?: Record<string, string>[] },
	): Promise<boolean> => {
		await updateMutation.mutateAsync({ id, ...data })
		return true
	}

	const handleDelete = async (id: string): Promise<void> => {
		await deleteMutation.mutateAsync({ id })
	}

	const handleStatusChange = async (
		id: string,
		status: GamStatus,
		note?: string,
	): Promise<void> => {
		await statusMutation.mutateAsync({ id, status, note })
	}

	const handleExport = async (
		format: "PDF" | "XLSX",
		row: GamRow,
		fields: GamField[],
		tableFields?: GamTableField[],
	): Promise<void> => {
		await exportMutation.mutateAsync({ format, row, fields, tableFields })
	}

	const handleFieldChange = ({
		fieldId,
		value,
	}: {
		fieldId: string
		value: string
	}) => {
		if (fieldId !== "propertyNumber") return
		const selectedItem = itemByStockNo.get(value)
		if (!selectedItem) return
		return {
			description: selectedItem.description,
			propertyPlantEquipment:
				selectedItem.category === "PPE"
					? "Property, Plant and Equipment"
					: selectedItem.category,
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
			tableFields={config.tableFields}
			rows={workbenchRows}
			isLoading={isLoading || isFetching}
			onCreate={handleCreate}
			onUpdate={handleUpdate}
			onDelete={handleDelete}
			onStatusChange={handleStatusChange}
			onExport={handleExport}
			onFieldChange={handleFieldChange}
			onGenerateId={(index: number) => `PC-2026-${String(index).padStart(4, "0")}`}
		/>
	)
}
