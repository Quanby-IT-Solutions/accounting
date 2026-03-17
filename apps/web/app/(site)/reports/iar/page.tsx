"use client"

import { useMemo } from "react"

import {
	GamReportWorkbench,
	type GamField,
	type GamRow,
	type GamStatus,
} from "@/features/gam/components/gam-report-workbench"
import { IarPreview } from "@/features/gam/components/iar-preview"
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

function summarizeItems(tableRows: Record<string, string>[] | undefined) {
	const rows = (tableRows ?? []).filter(row => (row.description ?? "").trim().length > 0)
	const itemName = rows
		.map(row => row.description?.trim())
		.filter(Boolean)
		.join("; ")
	const acceptedQty = rows
		.reduce((sum, row) => sum + (Number(row.quantity || "0") || 0), 0)
		.toString()
	return {
		itemName,
		acceptedQty: acceptedQty !== "0" ? acceptedQty : "",
	}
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
		return Array.from(
			new Set(list.map(row => row.prNo).filter((value): value is string => Boolean(value)))
		)
	}, [purchaseRequestsQuery.data])
	const purchaseRequestMap = useMemo(() => {
		const list = purchaseRequestsQuery.data ?? []
		return new Map(list.map(row => [row.prNo, row]))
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
			tableRows:
				row.items && row.items.length > 0
					? row.items.map(item => ({
							stockNo: item.stockNo ?? "",
							description: item.description ?? "",
							unit: item.unit ?? "",
							quantity: item.quantity ?? "",
							unitCost: item.unitCost ?? "",
							totalAmount: item.totalAmount ?? "",
							remarks: item.remarks ?? "",
						}))
					: (purchaseRequestMap.get(row.purchaseRequestRef ?? "")?.items ?? []).map(item => ({
							stockNo: item.stockNo ?? "",
							description: item.description ?? "",
							unit: item.unit ?? "",
							quantity: String(item.quantity ?? ""),
							unitCost: String(item.unitCost ?? ""),
							totalAmount: String(item.totalCost ?? ""),
							remarks: item.remarks ?? "",
						})),
			status: normalizeStatus(row.status),
			note: row.purchaseRequestRef ? `PR Ref: ${row.purchaseRequestRef}` : undefined,
			updatedAt: row.updatedAt,
			updatedBy: "inspection.officer",
		}))
	}, [iarQuery.data, purchaseRequestMap])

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
					const summary = summarizeItems(data.tableRows)
					await createMutation.mutateAsync({
						iarNo: data.values.iarNo ?? "",
						purchaseRequestRef: data.values.purchaseRequestRef ?? "",
						poNo: data.values.poNo ?? "",
						supplier: data.values.supplier ?? "",
						deliveryDate: data.values.deliveryDate ?? "",
						itemName: summary.itemName || data.values.itemName || "",
						acceptedQty: summary.acceptedQty || data.values.acceptedQty || "0",
						rejectedQty: data.values.rejectedQty ?? "0",
						batchNo: data.values.batchNo ?? "",
						manufacturingDate: data.values.manufacturingDate ?? "",
						expiryDate: data.values.expiryDate ?? "",
						warehouseLocation: data.values.warehouseLocation ?? "",
						inspectionRemarks: data.values.inspectionRemarks ?? "",
						status: data.status ?? "Draft",
						items: (data.tableRows ?? []).map(row => ({
							stockNo: row.stockNo ?? "",
							description: row.description ?? "",
							unit: row.unit ?? "",
							quantity: row.quantity ?? "0",
							unitCost: row.unitCost ?? "0",
							totalAmount: row.totalAmount ?? "0",
							remarks: row.remarks ?? "",
						})),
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
					const summary = summarizeItems(data.tableRows)
					await updateMutation.mutateAsync({
						id: backendId,
						payload: {
							iarNo: data.values.iarNo ?? "",
							purchaseRequestRef: data.values.purchaseRequestRef ?? "",
							poNo: data.values.poNo ?? "",
							supplier: data.values.supplier ?? "",
							deliveryDate: data.values.deliveryDate ?? "",
							itemName: summary.itemName || data.values.itemName || "",
							acceptedQty: summary.acceptedQty || data.values.acceptedQty || "0",
							rejectedQty: data.values.rejectedQty ?? "0",
							batchNo: data.values.batchNo ?? "",
							manufacturingDate: data.values.manufacturingDate ?? "",
							expiryDate: data.values.expiryDate ?? "",
							warehouseLocation: data.values.warehouseLocation ?? "",
							inspectionRemarks: data.values.inspectionRemarks ?? "",
							status: data.status ?? "Draft",
							items: (data.tableRows ?? []).map(row => ({
								stockNo: row.stockNo ?? "",
								description: row.description ?? "",
								unit: row.unit ?? "",
								quantity: row.quantity ?? "0",
								unitCost: row.unitCost ?? "0",
								totalAmount: row.totalAmount ?? "0",
								remarks: row.remarks ?? "",
							})),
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
			onFieldChange={({ fieldId, value, form }) => {
				if (fieldId !== "purchaseRequestRef") return
				const selected = purchaseRequestMap.get(value)
				if (!selected) return
				const items = selected.items ?? []
				const combinedDescription = items
					.map(item => item.description)
					.filter(Boolean)
					.join("; ")
				const totalQuantity = items
					.reduce((sum, item) => sum + (Number(item.quantity || "0") || 0), 0)
					.toString()
				const tableRows = items.map(item => ({
					stockNo: item.stockNo ?? "",
					description: item.description ?? "",
					unit: item.unit ?? "",
					quantity: String(item.quantity ?? ""),
					unitCost: String(item.unitCost ?? ""),
					totalAmount: String(item.totalCost ?? ""),
					remarks: item.remarks ?? "",
				}))
				return {
					formPatch: {
						itemName: combinedDescription || form.itemName || "",
						acceptedQty: totalQuantity !== "0" ? totalQuantity : form.acceptedQty || "",
						poNo: form.poNo || selected.prNo,
						supplier: form.supplier || "TBD Supplier",
						deliveryDate: form.deliveryDate || new Date().toISOString().slice(0, 10),
					},
					tableRows,
				}
			}}
			renderPreview={({ form, tableRows }) => {
				const selected = purchaseRequestMap.get(form.purchaseRequestRef ?? "")
				const items = (tableRows ?? []).map(row => ({
					stockNo: row.stockNo ?? "",
					description: row.description ?? "",
					unit: row.unit ?? "",
					quantity: row.quantity ?? "",
					unitCost: row.unitCost ?? "",
					totalAmount: row.totalAmount ?? "",
				}))

				if (items.length === 0 && (form.itemName || form.acceptedQty)) {
					items.push({
						stockNo: "",
						description: form.itemName ?? "",
						unit: "",
						quantity: form.acceptedQty ?? "",
						unitCost: "",
						totalAmount: "",
					})
				}

				return (
					<IarPreview
						entityName={selected?.entityName ?? ""}
						fundCluster={selected?.fundCluster ?? ""}
						supplier={form.supplier ?? ""}
						iarNo={form.iarNo ?? ""}
						poNo={form.poNo ?? ""}
						deliveryDate={form.deliveryDate ?? ""}
						invoiceNo={form.batchNo ?? ""}
						requestingOffice={selected?.officeSection ?? ""}
						responsibilityCenterCode={selected?.responsibilityCenterCode ?? ""}
						items={items}
						dateInspected={form.deliveryDate ?? ""}
						dateReceived={form.deliveryDate ?? ""}
						inspectionOfficer="Inspection Officer/Inspection Committee"
						supplyCustodian="Supply and/or Property Custodian"
					/>
				)
			}}
		/>
	)
}
