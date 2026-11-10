"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type TrialBalanceRun = V1Outputs["trialBalance"]["list"][number]
export type TrialBalanceRunDetail = V1Outputs["trialBalance"]["get"]
export type TrialBalanceLine = TrialBalanceRunDetail["lines"][number]
export type TrialBalanceAnnotation = TrialBalanceRunDetail["annotations"][number]
export type TrialBalanceExport = V1Outputs["trialBalance"]["export"]
export type TrialBalanceLedger = V1Outputs["trialBalance"]["ledger"]

export type TrialBalanceListInput = V1Inputs["trialBalance"]["list"]
export type TrialBalanceGenerateInput = V1Inputs["trialBalance"]["generate"]
export type TrialBalanceReviewInput = V1Inputs["trialBalance"]["review"]
export type TrialBalanceAnnotateInput = V1Inputs["trialBalance"]["annotate"]
export type TrialBalanceExportInput = V1Inputs["trialBalance"]["export"]

async function invalidateTrialBalanceQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.trialBalance.key() })
}

export function useTrialBalanceRunsQuery(input?: TrialBalanceListInput, enabled = true) {
	return useQuery(
		orpc.trialBalance.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useTrialBalanceRunQuery(id: number | null, enabled = true) {
	return useQuery(
		orpc.trialBalance.get.queryOptions({
			input: { id: id ?? 0 },
			staleTime: 30 * 1000,
			enabled: enabled && id !== null && id > 0,
		})
	)
}

export function useGenerateTrialBalanceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.trialBalance.generate.mutationOptions({
			onSuccess: async () => invalidateTrialBalanceQueries(queryClient),
		})
	)
}

export function useReviewTrialBalanceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.trialBalance.review.mutationOptions({
			onSuccess: async () => invalidateTrialBalanceQueries(queryClient),
		})
	)
}

export function useAnnotateTrialBalanceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.trialBalance.annotate.mutationOptions({
			onSuccess: async () => invalidateTrialBalanceQueries(queryClient),
		})
	)
}

export function useExportTrialBalanceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.trialBalance.export.mutationOptions({
			onSuccess: async () => invalidateTrialBalanceQueries(queryClient),
		})
	)
}

export function useSupportingScheduleQuery(runId: number | null, lineId: number | null) {
	return useQuery(
		orpc.trialBalance.supportingSchedule.queryOptions({
			input: { runId: runId ?? 0, lineId: lineId ?? 0 },
			enabled: Boolean(runId && lineId),
			staleTime: 0,
		})
	)
}

export function useTrialBalanceLedgerQuery(
	runId: number | null,
	lineId: number | null,
	month?: number
) {
	return useQuery(
		orpc.trialBalance.ledger.queryOptions({
			input: { runId: runId ?? 0, lineId: lineId ?? 0, ...(month ? { month } : {}) },
			enabled: Boolean(runId && lineId),
			staleTime: 0,
		})
	)
}
