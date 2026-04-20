"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type SupplyPurchaseOrderListParams = V1Inputs["supplyPurchaseOrders"]["list"]

export function useSupplyPurchaseOrdersQuery(params?: SupplyPurchaseOrderListParams) {
	return useQuery(
		orpc.supplyPurchaseOrders.list.queryOptions({
			input: params,
			staleTime: 30 * 1000,
		})
	)
}

export function useSupplyPurchaseOrderQuery(id: string) {
	return useQuery({
		...orpc.supplyPurchaseOrders.get.queryOptions({ input: { id } }),
		enabled: id.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateSupplyPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.supplyPurchaseOrders.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.supplyPurchaseOrders.key() })
			},
		})
	)
}

export function useUpdateSupplyPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.supplyPurchaseOrders.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.supplyPurchaseOrders.key() })
			},
		})
	)
}

export function useSetSupplyPurchaseOrderStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.supplyPurchaseOrders.setStatus.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.supplyPurchaseOrders.key() })
			},
		})
	)
}

export function useDeleteSupplyPurchaseOrderMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.supplyPurchaseOrders.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.supplyPurchaseOrders.key() })
			},
		})
	)
}
