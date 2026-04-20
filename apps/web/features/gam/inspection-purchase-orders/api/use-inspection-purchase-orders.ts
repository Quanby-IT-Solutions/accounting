"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type InspectionPurchaseOrderListParams = V1Inputs["inspectionPurchaseOrders"]["list"]

export function useInspectionPurchaseOrdersQuery(params?: InspectionPurchaseOrderListParams) {
	return useQuery(
		orpc.inspectionPurchaseOrders.list.queryOptions({
			input: params,
			staleTime: 30 * 1000,
		})
	)
}

export function useInspectionPurchaseOrderQuery(id: string) {
	return useQuery({
		...orpc.inspectionPurchaseOrders.get.queryOptions({ input: { id } }),
		enabled: id.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateInspectionPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.inspectionPurchaseOrders.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.inspectionPurchaseOrders.key() })
			},
		})
	)
}

export function useUpdateInspectionPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.inspectionPurchaseOrders.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.inspectionPurchaseOrders.key() })
			},
		})
	)
}

export function useSetInspectionPurchaseOrderStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.inspectionPurchaseOrders.setStatus.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.inspectionPurchaseOrders.key() })
			},
		})
	)
}

export function useDeleteInspectionPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.inspectionPurchaseOrders.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.inspectionPurchaseOrders.key() })
			},
		})
	)
}
