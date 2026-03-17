"use client"

import { GamReportWorkbench, type GamField, type GamStatus, type GamRow, type GamTableField } from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import {
	usePpelcReportsQuery,
	useCreatePpelcReportMutation,
	useUpdatePpelcReportMutation,
	useDeletePpelcReportMutation,
} from "@/features/gam/ppelc-reports/api/use-ppelc-reports"

export default function Page() {
	const { data: rows = [], isLoading, isFetching } = usePpelcReportsQuery()
	const createMutation = useCreatePpelcReportMutation()
	const updateMutation = useUpdatePpelcReportMutation()
	const deleteMutation = useDeletePpelcReportMutation()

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

	const config = newReportConfigs["ppelc"]

	return (
		<GamReportWorkbench
			title={config.title}
			description={config.description}
			reportCode={config.reportCode}
			moduleKey={config.moduleKey}
			regulatoryBasis={config.regulatoryBasis}
			story={config.story}
			acceptanceChecks={config.acceptanceChecks}
			fields={config.fields}
			tableFields={config.tableFields}
			rows={rows}
			isLoading={isLoading || isFetching}
			onCreate={handleCreate}
			onUpdate={handleUpdate}
			onDelete={handleDelete}
			onGenerateId={(index: number) => `PPELC-2026-${String(index).padStart(4, "0")}`}
		/>
	)
}
