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
			const firstEntry = report.entries?.[0]
			return {
				id: report.splcNo,
				values: {
					entityName: report.entityName ?? "",
					fundCluster: report.fundCluster ?? "",
					semiExpendableProperty: report.semiExpendableProperty ?? "",
					description: report.description ?? "",
					uacsObjectCode: report.uacsObjectCode ?? "",
					repairHistory: report.repairHistory ?? "",
					entryDate: firstEntry?.entryDate ?? "",
					reference: firstEntry?.reference ?? "",
					receiptQty: firstEntry?.receiptQty ?? "",
					unitCost: firstEntry?.unitCost ?? "",
					totalCost: firstEntry?.totalCost ?? "",
					issuesTransfersAdjustments: firstEntry?.issuesTransfersAdjustments ?? "",
					accumulatedImpairmentLosses: firstEntry?.accumulatedImpairmentLosses ?? "",
					adjustedCost: firstEntry?.adjustedCost ?? "",
					natureOfRepair: firstEntry?.natureOfRepair ?? "",
					amount: firstEntry?.amount ?? "",
				},
				status: toGamStatus(report.status),
				updatedAt: report.updatedAt ?? report.createdAt ?? new Date().toISOString(),
				updatedBy: "reports.user",
			}
		})
	}, [query.data])

	const handleCreate = async (data: {
		values: Record<string, string>
		tableRows?: Record<string, string>[]
	}): Promise<boolean> => {
		const values = data.values
		try {
			await createMutation.mutateAsync({
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				entries: [
					{
						entryDate: values.entryDate || undefined,
						reference: values.reference || undefined,
						receiptQty: values.receiptQty || undefined,
						unitCost: values.unitCost || undefined,
						totalCost: values.totalCost || undefined,
						issuesTransfersAdjustments: values.issuesTransfersAdjustments || undefined,
						accumulatedImpairmentLosses: values.accumulatedImpairmentLosses || undefined,
						adjustedCost: values.adjustedCost || undefined,
						natureOfRepair: values.natureOfRepair || undefined,
						amount: values.amount || undefined,
					},
				],
			})
			return true
		} catch {
			return false
		}
	}

	const handleUpdate = async (
		id: string,
		data: { values: Record<string, string>; tableRows?: Record<string, string>[] }
	): Promise<boolean> => {
		const values = data.values
		try {
			await updateMutation.mutateAsync({
				id,
				entityName: values.entityName || undefined,
				fundCluster: values.fundCluster || undefined,
				semiExpendableProperty: values.semiExpendableProperty || undefined,
				description: values.description || undefined,
				uacsObjectCode: values.uacsObjectCode || undefined,
				repairHistory: values.repairHistory || undefined,
				entries: [
					{
						entryDate: values.entryDate || undefined,
						reference: values.reference || undefined,
						receiptQty: values.receiptQty || undefined,
						unitCost: values.unitCost || undefined,
						totalCost: values.totalCost || undefined,
						issuesTransfersAdjustments: values.issuesTransfersAdjustments || undefined,
						accumulatedImpairmentLosses: values.accumulatedImpairmentLosses || undefined,
						adjustedCost: values.adjustedCost || undefined,
						natureOfRepair: values.natureOfRepair || undefined,
						amount: values.amount || undefined,
					},
				],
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
