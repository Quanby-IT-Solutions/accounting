"use client"

import { useMemo } from "react"

import {
	GamReportWorkbench,
	type GamField,
	type GamRow,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { useItemsQuery } from "@/features/gam/items/api/use-items"
import {
	usePpelcReportsQuery,
	useCreatePpelcReportMutation,
	useUpdatePpelcReportMutation,
	useDeletePpelcReportMutation,
} from "@/features/gam/ppelc-reports/api/use-ppelc-reports"

export default function Page() {
	const { data: rows = [], isLoading, isFetching } = usePpelcReportsQuery()
	const { data: items = [] } = useItemsQuery()
	const createMutation = useCreatePpelcReportMutation()
	const updateMutation = useUpdatePpelcReportMutation()
	const deleteMutation = useDeletePpelcReportMutation()
	const config = newReportConfigs["ppelc"]

	const itemByStockNo = useMemo(
		() => new Map(items.map(item => [item.stockNo, item] as const)),
		[items]
	)

	const fields = useMemo<GamField[]>(() => {
		const itemOptions = Array.from(
			new Set([
				...items.map(item => item.stockNo),
				...rows
					.map(row => row.values.objectAccountCode ?? "")
					.filter((code): code is string => code.trim().length > 0),
			])
		)
		return config.fields.map(field => {
			if (field.id !== "objectAccountCode") return field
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

	const handleFieldChange = ({
		fieldId,
		value,
	}: {
		fieldId: string
		value: string
	}) => {
		if (fieldId !== "objectAccountCode") return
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
			onFieldChange={handleFieldChange}
			onGenerateId={(index: number) => `PPELC-2026-${String(index).padStart(4, "0")}`}
		/>
	)
}
