"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function usePurchaseRequestsQuery() {
	return useQuery(orpc.purchaseRequests.list.queryOptions())
}

export function useCreatePurchaseRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.purchaseRequests.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.purchaseRequests.key() })
			},
		}),
	)
}

export function useUpdatePurchaseRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.purchaseRequests.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.purchaseRequests.key() })
			},
		}),
	)
}

export function useDeletePurchaseRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.purchaseRequests.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.purchaseRequests.key() })
			},
		}),
	)
}
