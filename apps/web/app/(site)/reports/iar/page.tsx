"use client"

import { useMemo } from "react"

import {
	GamReportWorkbench,
	type GamField,
	type GamRow,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import {
	useCreateInspectionAndAcceptanceReportMutation,
	useDeleteInspectionAndAcceptanceReportMutation,
	useInspectionAndAcceptanceReportsQuery,
	useUpdateInspectionAndAcceptanceReportMutation,
} from "@/features/gam/inspection-and-acceptance-reports/api/use-inspection-and-acceptance-reports"
import { usePurchaseRequestsQuery } from "@/features/gam/purchase-request/api/use-purchase-request"

function normalizeStatus(status: string): GamStatus {
	if (status === "Approved") return "Approved"
	if (status === "Submitted") return "Submitted"
	if (status === "Closed") return "Closed"
	if (status === "Returned") return "Returned"
	if (status === "Cancelled") return "Cancelled"
	return "Draft"
}

export default function Page() {
	const baseConfig = newReportConfigs["iar"]
	const iarQuery = useInspectionAndAcceptanceReportsQuery()
	const purchaseRequestsQuery = usePurchaseRequestsQuery()
	const createMutation = useCreateInspectionAndAcceptanceReportMutation()
	const updateMutation = useUpdateInspectionAndAcceptanceReportMutation()
	const deleteMutation = useDeleteInspectionAndAcceptanceReportMutation()

	const purchaseRequestOptions = useMemo(() => {
		const list = purchaseRequestsQuery.data ?? []
		return Array.from(new Set(list.map(row => row.prNo).filter((value): value is string => Boolean(value))))
	}, [purchaseRequestsQuery.data])

	const fields = useMemo<GamField[]>(() => {
		return baseConfig.fields.map(field => {
			if (field.id !== "purchaseRequestRef") return field
			return {
				...field,
				options: purchaseRequestOptions,
			}
		})
	}, [baseConfig.fields, purchaseRequestOptions])

	const rows = useMemo<GamRow[]>(() => {
		const list = iarQuery.data ?? []
		return list.map(row => ({
			id: row.iarNo,
			values: {
				iarNo: row.iarNo,
				purchaseRequestRef: row.purchaseRequestRef ?? "",
				poNo: row.poNo,
				supplier: row.supplier,
				deliveryDate: row.deliveryDate ? row.deliveryDate.slice(0, 10) : "",
				itemName: row.itemName,
				acceptedQty: row.acceptedQty,
				rejectedQty: row.rejectedQty,
				batchNo: row.batchNo ?? "",
				manufacturingDate: row.manufacturingDate ? row.manufacturingDate.slice(0, 10) : "",
				expiryDate: row.expiryDate ? row.expiryDate.slice(0, 10) : "",
				warehouseLocation: row.warehouseLocation ?? "",
				inspectionRemarks: row.inspectionRemarks ?? "",
			},
			status: normalizeStatus(row.status),
			note: row.purchaseRequestRef ? `PR Ref: ${row.purchaseRequestRef}` : undefined,
			updatedAt: row.updatedAt,
			updatedBy: "inspection.officer",
		}))
	}, [iarQuery.data])

	const findBackendId = (iarNo: string) => {
		return (iarQuery.data ?? []).find(row => row.iarNo === iarNo)?.id
	}

	return (
		<GamReportWorkbench
			{...baseConfig}
			fields={fields}
			rows={rows}
			isLoading={iarQuery.isLoading || purchaseRequestsQuery.isLoading}
			onCreate={async data => {
				try {
					await createMutation.mutateAsync({
						iarNo: data.values.iarNo ?? "",
						purchaseRequestRef: data.values.purchaseRequestRef ?? "",
						poNo: data.values.poNo ?? "",
						supplier: data.values.supplier ?? "",
						deliveryDate: data.values.deliveryDate ?? "",
						itemName: data.values.itemName ?? "",
						acceptedQty: data.values.acceptedQty ?? "0",
						rejectedQty: data.values.rejectedQty ?? "0",
						batchNo: data.values.batchNo ?? "",
						manufacturingDate: data.values.manufacturingDate ?? "",
						expiryDate: data.values.expiryDate ?? "",
						warehouseLocation: data.values.warehouseLocation ?? "",
						inspectionRemarks: data.values.inspectionRemarks ?? "",
						status: data.status ?? "Draft",
					})
					return true
				} catch {
					return false
				}
			}}
			onUpdate={async (iarNo, data) => {
				const backendId = findBackendId(iarNo)
				if (!backendId) return false
				try {
					await updateMutation.mutateAsync({
						id: backendId,
						payload: {
							iarNo: data.values.iarNo ?? "",
							purchaseRequestRef: data.values.purchaseRequestRef ?? "",
							poNo: data.values.poNo ?? "",
							supplier: data.values.supplier ?? "",
							deliveryDate: data.values.deliveryDate ?? "",
							itemName: data.values.itemName ?? "",
							acceptedQty: data.values.acceptedQty ?? "0",
							rejectedQty: data.values.rejectedQty ?? "0",
							batchNo: data.values.batchNo ?? "",
							manufacturingDate: data.values.manufacturingDate ?? "",
							expiryDate: data.values.expiryDate ?? "",
							warehouseLocation: data.values.warehouseLocation ?? "",
							inspectionRemarks: data.values.inspectionRemarks ?? "",
							status: data.status ?? "Draft",
						},
					})
					return true
				} catch {
					return false
				}
			}}
			onDelete={async iarNo => {
				const backendId = findBackendId(iarNo)
				if (!backendId) return
				await deleteMutation.mutateAsync(backendId)
			}}
			onStatusChange={async (iarNo, status, note) => {
				const backendId = findBackendId(iarNo)
				if (!backendId) return
				await updateMutation.mutateAsync({
					id: backendId,
					payload: {
						status,
						inspectionRemarks: note,
					},
				})
			}}
			onGenerateId={index => `IAR-${new Date().getFullYear()}-${String(index).padStart(4, "0")}`}
		/>
	)
}
