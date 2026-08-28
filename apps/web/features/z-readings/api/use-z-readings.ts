"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type ZReading = V1Outputs["zReadings"]["list"][number]
export type ZReadingListInput = V1Inputs["zReadings"]["list"]
export type CloseZReadingInput = V1Inputs["zReadings"]["close"]
export type ReviewZReadingInput = V1Inputs["zReadings"]["review"]
export type FileZReadingInput = V1Inputs["zReadings"]["file"]
export type PrintZReadingInput = V1Inputs["zReadings"]["print"]
export type ExportZReadingInput = V1Inputs["zReadings"]["export"]
export type CorrectZReadingInput = V1Inputs["zReadings"]["correct"]
export type ZReadingAutomationHealth = V1Outputs["zReadings"]["health"]

export function useZReadingAutomationHealthQuery(enabled = true) {
	return useQuery({
		...orpc.zReadings.health.queryOptions(),
		enabled,
		staleTime: 30_000,
		refetchInterval: 60_000,
	})
}

async function invalidateZReadingQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.zReadings.key() })
}

export function useZReadingsQuery(input?: ZReadingListInput, enabled = true) {
	return useQuery(
		orpc.zReadings.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useZReadingQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.zReadings.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useCloseZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.close.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}

export function useReviewZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.review.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}

export function useFileZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.file.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}

export function usePrintZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.print.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}

export function useExportZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.export.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}

export function useCorrectZReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.zReadings.correct.mutationOptions({
			onSuccess: async () => invalidateZReadingQueries(queryClient),
		})
	)
}
