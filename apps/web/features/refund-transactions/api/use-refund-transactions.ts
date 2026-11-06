"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type RefundTransaction = V1Outputs["refundTransactions"]["list"][number]
export type RefundTransactionListInput = V1Inputs["refundTransactions"]["list"]
export type RequestRefundInput = V1Inputs["refundTransactions"]["request"]
export type UpdateRefundInput = V1Inputs["refundTransactions"]["update"]
export type ApproveRefundInput = V1Inputs["refundTransactions"]["approve"]
export type RejectRefundInput = V1Inputs["refundTransactions"]["reject"]
export type PostRefundInput = V1Inputs["refundTransactions"]["post"]

async function invalidateRefundQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.refundTransactions.key() })
	await invalidateAccountingPostingQueries(queryClient)
}

export function useRefundTransactionsQuery(input?: RefundTransactionListInput, enabled = true) {
	return useQuery(
		orpc.refundTransactions.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useRefundTransactionQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.refundTransactions.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useRequestRefundTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.refundTransactions.request.mutationOptions({
			onSuccess: async () => invalidateRefundQueries(queryClient),
		})
	)
}

export function useUpdateRefundTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.refundTransactions.update.mutationOptions({
			onSuccess: async () => invalidateRefundQueries(queryClient),
		})
	)
}

export function useApproveRefundTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.refundTransactions.approve.mutationOptions({
			onSuccess: async () => invalidateRefundQueries(queryClient),
		})
	)
}

export function useRejectRefundTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.refundTransactions.reject.mutationOptions({
			onSuccess: async () => invalidateRefundQueries(queryClient),
		})
	)
}

export function usePostRefundTransactionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.refundTransactions.post.mutationOptions({
			onSuccess: async () => invalidateRefundQueries(queryClient),
		})
	)
}
