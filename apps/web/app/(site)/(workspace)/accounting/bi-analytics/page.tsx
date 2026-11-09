"use client"

import { useState } from "react"
import { toast } from "sonner"

import type { CompanyBiFilters, CompanyBiRecordsQuery } from "@repo/contracts/company-bi"

import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"
import {
	useCompanyBiData,
	useCompanyBiDefinition,
	useCompanyBiEditor,
	useCompanyBiExport,
	useCompanyBiRecords,
} from "@/features/bi-analytics/api/use-company-bi"
import { BiRecordsDialog } from "@/features/bi-analytics/components/bi-records-dialog"
import { CompanyBiDashboardView } from "@/features/bi-analytics/components/company-bi-dashboard"
import {
	downloadCompanyBiExport,
	openCompanyBiPrintWindow,
} from "@/features/bi-analytics/lib/company-bi-export"
import { defaultCompanyBiFilters } from "@/features/bi-analytics/lib/company-bi-format"

export default function BiAnalyticsPage() {
	const workspace = useRealtimeWorkspace()
	return <CompanyBiWorkspacePage key={`${workspace?.userId}:${workspace?.companyId}`} />
}

function CompanyBiWorkspacePage() {
	const [filters, setFilters] = useState<CompanyBiFilters>(defaultCompanyBiFilters)
	const [recordsInput, setRecordsInput] = useState<CompanyBiRecordsQuery | null>(null)
	const definitionQuery = useCompanyBiDefinition()
	const dataQuery = useCompanyBiData(filters)
	const editor = useCompanyBiEditor(definitionQuery.data)
	const recordsQuery = useCompanyBiRecords(recordsInput)
	const exportMutation = useCompanyBiExport()
	const [exporting, setExporting] = useState(false)
	const loadError = definitionQuery.error ?? dataQuery.error

	async function exportDashboard(action: "pdf" | "xlsx" | "print", widgetId?: string) {
		if (exporting || editor.status !== "saved") return
		const format = action === "print" ? "pdf" : action
		let printWindow: Window | undefined
		setExporting(true)
		try {
			if (action === "print") printWindow = openCompanyBiPrintWindow()
			const result = await exportMutation.mutateAsync({
				...filters,
				format,
				revision: editor.committedRevision,
				widgetId,
			})
			await downloadCompanyBiExport(result, printWindow)
			toast.success(
				action === "print"
					? "Print PDF opened. Choose Save as PDF in the print dialog."
					: `${format.toUpperCase()} export downloaded.`
			)
		} catch (error) {
			printWindow?.close()
			toast.error(error instanceof Error ? error.message : "Unable to export this dashboard.")
		} finally {
			setExporting(false)
		}
	}

	return (
		<>
			<CompanyBiDashboardView
				definition={editor.definition}
				snapshot={dataQuery.data}
				branches={dataQuery.branches}
				filters={filters}
				onFiltersChange={setFilters}
				loading={definitionQuery.isPending || dataQuery.isPending}
				refreshing={definitionQuery.isFetching || dataQuery.isFetching}
				error={
					loadError instanceof Error
						? loadError.message
						: loadError
							? "Unable to load company analytics."
							: null
				}
				canEdit={editor.canEdit}
				saveStatus={editor.status}
				saveError={editor.error}
				onCommit={editor.commit}
				onRetrySave={editor.retry}
				onDiscard={editor.discard}
				onReload={() => void editor.reload()}
				onRefresh={() => {
					void Promise.all([definitionQuery.refetch(), dataQuery.refetch()])
				}}
				onRecords={selection =>
					setRecordsInput({ ...filters, ...selection, page: 1, pageSize: 25 })
				}
				onExport={(format, widgetId) => void exportDashboard(format, widgetId)}
				exporting={exporting}
			/>
			<BiRecordsDialog
				input={recordsInput}
				data={recordsQuery.data}
				loading={recordsQuery.isFetching}
				error={recordsQuery.error instanceof Error ? recordsQuery.error.message : null}
				onClose={() => setRecordsInput(null)}
				onPage={page => setRecordsInput(current => (current ? { ...current, page } : null))}
				onRetry={() => void recordsQuery.refetch()}
			/>
		</>
	)
}
