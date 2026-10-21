"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type JournalBatch = V1Outputs["accountingEngine"]["list"][number]
export type JournalBatchDetail = V1Outputs["accountingEngine"]["get"]
export type JournalBatchLine = JournalBatchDetail["lines"][number]
export type JournalBatchAuditEvent = JournalBatchDetail["auditTrail"][number]

export type ListJournalBatchesInput = V1Inputs["accountingEngine"]["list"]
export type GenerateJournalBatchInput = V1Inputs["accountingEngine"]["generate"]
export type PostJournalBatchInput = V1Inputs["accountingEngine"]["post"]
export type RetryJournalBatchInput = V1Inputs["accountingEngine"]["retry"]
export type SetJournalBatchStatusInput = V1Inputs["accountingEngine"]["setStatus"]

async function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
	await invalidateAccountingPostingQueries(queryClient)
}

export function useJournalBatchesQuery(input?: ListJournalBatchesInput, enabled = true) {
	return useQuery(
		orpc.accountingEngine.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useJournalBatchQuery(id: number | null) {
	return useQuery(
		orpc.accountingEngine.get.queryOptions({
			input: { id: id ?? 0 },
			enabled: typeof id === "number" && id > 0,
		})
	)
}

export function useGenerateJournalBatchMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountingEngine.generate.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function usePostJournalBatchMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountingEngine.post.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useRetryJournalBatchMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountingEngine.retry.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useSetJournalBatchStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountingEngine.setStatus.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}

export function useTraceJournalBatchSourceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.accountingEngine.traceSource.mutationOptions({
			onSuccess: async () => invalidate(queryClient),
		})
	)
}
