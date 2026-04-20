"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type DeliveryReceiptListParams = V1Inputs["deliveryReceipts"]["list"]

export function useDeliveryReceiptsQuery(params?: DeliveryReceiptListParams) {
	return useQuery(
		orpc.deliveryReceipts.list.queryOptions({
			input: params,
			staleTime: 30 * 1000,
		})
	)
}

export function useDeliveryReceiptQuery(id: string) {
	return useQuery({
		...orpc.deliveryReceipts.get.queryOptions({ input: { id } }),
		enabled: id.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateDeliveryReceiptMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.deliveryReceipts.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.deliveryReceipts.key() })
			},
		})
	)
}

export function useUpdateDeliveryReceiptMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.deliveryReceipts.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.deliveryReceipts.key() })
			},
		})
	)
}

export function useSetDeliveryReceiptStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.deliveryReceipts.setStatus.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.deliveryReceipts.key() })
			},
		})
	)
}

export function useDeleteDeliveryReceiptMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.deliveryReceipts.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.deliveryReceipts.key() })
			},
		})
	)
}
