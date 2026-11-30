"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type SalesReturn = V1Outputs["salesReturns"]["list"][number]
export type SalesReturnListInput = V1Inputs["salesReturns"]["list"]
export type RequestSalesReturnInput = V1Inputs["salesReturns"]["request"]
export type UpdateSalesReturnInput = V1Inputs["salesReturns"]["update"]
export type ApproveSalesReturnInput = V1Inputs["salesReturns"]["approve"]
export type RejectSalesReturnInput = V1Inputs["salesReturns"]["reject"]
export type PostSalesReturnInput = V1Inputs["salesReturns"]["post"]

async function invalidateSalesReturnQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.salesReturns.key() })
	await invalidateAccountingPostingQueries(queryClient)
}

export function useSalesReturnsQuery(input?: SalesReturnListInput, enabled = true) {
	return useQuery({
		...orpc.salesReturns.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		}),
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useSalesReturnQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.salesReturns.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useRequestSalesReturnMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesReturns.request.mutationOptions({
			onSuccess: async () => invalidateSalesReturnQueries(queryClient),
		})
	)
}

export function useUpdateSalesReturnMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesReturns.update.mutationOptions({
			onSuccess: async () => invalidateSalesReturnQueries(queryClient),
		})
	)
}

export function useApproveSalesReturnMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesReturns.approve.mutationOptions({
			onSuccess: async () => invalidateSalesReturnQueries(queryClient),
		})
	)
}

export function useRejectSalesReturnMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesReturns.reject.mutationOptions({
			onSuccess: async () => invalidateSalesReturnQueries(queryClient),
		})
	)
}

export function usePostSalesReturnMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesReturns.post.mutationOptions({
			onSuccess: async () => invalidateSalesReturnQueries(queryClient),
		})
	)
}
