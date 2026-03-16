"use client"

import { useMemo } from "react"

import {
	GamReportWorkbench,
	type GamRow,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import {
	useCreateSplcReportMutation,
	useDeleteSplcReportMutation,
	useSplcReportsQuery,
	useUpdateSplcReportMutation,
} from "@/features/gam/splc-reports/use-splc-reports"

function toGamStatus(status: string): GamStatus {
	if (status === "Draft") return "Draft"
	if (status === "Submitted") return "Submitted"
	if (status === "Approved") return "Approved"
	if (status === "Closed") return "Closed"
	if (status === "Returned") return "Returned"
	if (status === "Cancelled") return "Cancelled"
	return "Draft"
}

export default function Page() {
	const config = newReportConfigs["splc"]
	const query = useSplcReportsQuery()
	const createMutation = useCreateSplcReportMutation()
	const updateMutation = useUpdateSplcReportMutation()
	const deleteMutation = useDeleteSplcReportMutation()

	const rows = useMemo<GamRow[]>(() => {
		const reports = query.data ?? []
		return reports.map(report => {
			return {
				id: report.splcNo,
				values: {
					entityName: report.entityName ?? "",
					fundCluster: report.fundCluster ?? "",
					semiExpendableProperty: report.semiExpendableProperty ?? "",
					description: report.description ?? "",
					uacsObjectCode: report.uacsObjectCode ?? "",
					repairHistory: report.repairHistory ?? "",
				},
				tableRows: (report.entries ?? []).map(entry => ({
					entryDate: entry.entryDate ?? "",
					reference: entry.reference ?? "",
					receiptQty: entry.receiptQty ?? "",
					unitCost: entry.unitCost ?? "",
					totalCost: entry.totalCost ?? "",
					issuesTransfersAdjustments: entry.issuesTransfersAdjustments ?? "",
					accumulatedImpairmentLosses: entry.accumulatedImpairmentLosses ?? "",
					adjustedCost: entry.adjustedCost ?? "",
					natureOfRepair: entry.natureOfRepair ?? "",
					amount: entry.amount ?? "",
				})),
				status: toGamStatus(report.status),
				updatedAt: report.updatedAt ?? report.createdAt ?? new Date().toISOString(),
				updatedBy: "reports.user",
			}
		})
	}, [query.data])

	const handleCreate = async (data: {
		values: Record<string, string>
		tableRows?: Record<string, string>[]
		status?: GamStatus
	}): Promise<boolean> => {
		const values = data.values
		const entries = (data.tableRows ?? []).map(row => ({
			entryDate: row.entryDate || undefined,
			reference: row.reference || undefined,
			receiptQty: row.receiptQty || undefined,
			unitCost: row.unitCost || undefined,
			totalCost: row.totalCost || undefined,
			issuesTransfersAdjustments: row.issuesTransfersAdjustments || undefined,
			accumulatedImpairmentLosses: row.accumulatedImpairmentLosses || undefined,
			adjustedCost: row.adjustedCost || undefined,
			natureOfRepair: row.natureOfRepair || undefined,
			amount: row.amount || undefined,
		}))
		try {
			await createMutation.mutateAsync({
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				status: data.status,
				entries,
			})
			return true
		} catch {
			return false
		}
	}

	const handleUpdate = async (
		id: string,
		data: {
			values: Record<string, string>
			tableRows?: Record<string, string>[]
			status?: GamStatus
		}
	): Promise<boolean> => {
		const values = data.values
		const entries = (data.tableRows ?? []).map(row => ({
			entryDate: row.entryDate || undefined,
			reference: row.reference || undefined,
			receiptQty: row.receiptQty || undefined,
			unitCost: row.unitCost || undefined,
			totalCost: row.totalCost || undefined,
			issuesTransfersAdjustments: row.issuesTransfersAdjustments || undefined,
			accumulatedImpairmentLosses: row.accumulatedImpairmentLosses || undefined,
			adjustedCost: row.adjustedCost || undefined,
			natureOfRepair: row.natureOfRepair || undefined,
			amount: row.amount || undefined,
		}))
		try {
			await updateMutation.mutateAsync({
				id,
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				status: data.status,
				entries,
			})
			return true
		} catch {
			return false
		}
	}

	const handleDelete = async (id: string): Promise<void> => {
		await deleteMutation.mutateAsync({ id })
	}

	const handleStatusChange = async (
		id: string,
		status: GamStatus,
	): Promise<void> => {
		await updateMutation.mutateAsync({ id, status })
	}

	return (
		<GamReportWorkbench
			{...config}
			rows={rows}
			isLoading={query.isLoading || query.isFetching}
			onCreate={handleCreate}
			onUpdate={handleUpdate}
			onDelete={handleDelete}
			onStatusChange={handleStatusChange}
		/>
	)
}
