"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type BirEisSubmission = V1Outputs["birEis"]["list"][number]
export type BirEisSubmissionDetail = V1Outputs["birEis"]["get"]
export type BirEisReportFilter = V1Inputs["birEis"]["exportReport"]

export function useBirEisHealthQuery(enabled = true) {
	return useQuery({ ...orpc.birEis.health.queryOptions(), enabled, staleTime: 15_000 })
}

export function useBirEisSubmissionsQuery(input: V1Inputs["birEis"]["list"], enabled = true) {
	return useQuery({
		...orpc.birEis.list.queryOptions({ input }),
		enabled,
		staleTime: 5_000,
		refetchInterval: enabled ? 10_000 : false,
	})
}

export function useBirEisSubmissionQuery(id: string, enabled = true) {
	return useQuery({
		...orpc.birEis.get.queryOptions({ input: { id } }),
		enabled,
		staleTime: 5_000,
		refetchInterval: enabled ? 10_000 : false,
	})
}

export function useBirEisReportQuery(input: V1Inputs["birEis"]["report"], enabled: boolean) {
	return useQuery({
		...orpc.birEis.report.queryOptions({ input }),
		enabled,
		staleTime: 5_000,
		refetchInterval: enabled ? 10_000 : false,
	})
}

export function useExportBirEisReportMutation() {
	return useMutation(orpc.birEis.exportReport.mutationOptions())
}

export function useRetryBirEisSubmissionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.birEis.retry.mutationOptions({
			onSuccess: async () => queryClient.invalidateQueries({ queryKey: orpc.birEis.key() }),
		})
	)
}
