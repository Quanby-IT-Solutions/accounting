"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

export type InspectionAndAcceptanceReportRecord = {
	id: number
	iarNo: string
	purchaseRequestId: number | null
	purchaseRequestRef?: string
	poNo: string
	supplier: string
	deliveryDate: string | null
	itemName: string
	acceptedQty: string
	rejectedQty: string
	inspectionRemarks: string | null
	status: string
	batchNo?: string
	manufacturingDate?: string | null
	expiryDate?: string | null
	warehouseLocation?: string
	items?: Array<{
		stockNo: string
		description: string
		unit: string
		quantity: string
		unitCost: string
		totalAmount: string
		remarks?: string
	}>
	createdAt: string
	updatedAt: string
}

export type InspectionAndAcceptanceReportPayload = {
	iarNo: string
	purchaseRequestRef?: string
	poNo: string
	supplier: string
	deliveryDate?: string
	itemName: string
	acceptedQty: string
	rejectedQty: string
	inspectionRemarks?: string
	status?: string
	batchNo?: string
	manufacturingDate?: string
	expiryDate?: string
	warehouseLocation?: string
	items?: Array<{
		stockNo?: string
		description: string
		unit?: string
		quantity?: string
		unitCost?: string
		totalAmount?: string
		remarks?: string
	}>
}

const iarKeys = {
	all: ["inspection-and-acceptance-reports"] as const,
	list: () => [...iarKeys.all, "list"] as const,
}

async function ensureOk<T>(response: Response): Promise<T> {
	if (!response.ok) {
		const message = await response.text()
		throw new Error(message || "Request failed")
	}
	return response.json() as Promise<T>
}

export function useInspectionAndAcceptanceReportsQuery() {
	return useQuery({
		queryKey: iarKeys.list(),
		queryFn: async () => {
			const response = await fetch("/api/v1/inspection-and-acceptance-reports", {
				cache: "no-store",
			})
			return ensureOk<InspectionAndAcceptanceReportRecord[]>(response)
		},
	})
}

export function useCreateInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (payload: InspectionAndAcceptanceReportPayload) => {
			const response = await fetch("/api/v1/inspection-and-acceptance-reports", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			})
			return ensureOk<InspectionAndAcceptanceReportRecord>(response)
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}

export function useUpdateInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({
			id,
			payload,
		}: {
			id: number
			payload: Partial<InspectionAndAcceptanceReportPayload>
		}) => {
			const response = await fetch(`/api/v1/inspection-and-acceptance-reports/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			})
			return ensureOk<InspectionAndAcceptanceReportRecord>(response)
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}

export function useDeleteInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (id: number) => {
			const response = await fetch(`/api/v1/inspection-and-acceptance-reports/${id}`, {
				method: "DELETE",
			})
			return ensureOk<{ ok: boolean; id: number }>(response)
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}
