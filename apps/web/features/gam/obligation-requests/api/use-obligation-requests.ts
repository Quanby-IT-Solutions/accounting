"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type ObligationRequestListParams = V1Inputs["obligationRequests"]["list"]

export function useObligationRequestsQuery(params?: ObligationRequestListParams) {
	return useQuery(
		orpc.obligationRequests.list.queryOptions({
			input: params,
			staleTime: 30 * 1000,
		})
	)
}

export function useObligationRequestQuery(id: string) {
	return useQuery({
		...orpc.obligationRequests.get.queryOptions({ input: { id } }),
		enabled: id.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateObligationRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.obligationRequests.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.obligationRequests.key() })
			},
		})
	)
}

export function useUpdateObligationRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.obligationRequests.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.obligationRequests.key() })
			},
		})
	)
}

export function useSetObligationRequestStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.obligationRequests.setStatus.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.obligationRequests.key() })
			},
		})
	)
}

export function useDeleteObligationRequestMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.obligationRequests.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.obligationRequests.key() })
			},
		})
	)
}
