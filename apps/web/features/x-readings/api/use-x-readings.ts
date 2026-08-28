"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type XReading = V1Outputs["xReadings"]["list"][number]
export type XReadingListInput = V1Inputs["xReadings"]["list"]
export type GenerateXReadingInput = V1Inputs["xReadings"]["generate"]
export type ReviewXReadingInput = V1Inputs["xReadings"]["review"]
export type UpdateXReadingInput = V1Inputs["xReadings"]["update"]
export type PrintXReadingInput = V1Inputs["xReadings"]["print"]
export type ExportXReadingInput = V1Inputs["xReadings"]["export"]
export type XReadingAutomationHealth = V1Outputs["xReadings"]["health"]

export function useXReadingAutomationHealthQuery(enabled = true) {
	return useQuery({
		...orpc.xReadings.health.queryOptions(),
		enabled,
		staleTime: 30_000,
		refetchInterval: 60_000,
	})
}

async function invalidateXReadingQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.xReadings.key() })
}

export function useXReadingsQuery(input?: XReadingListInput, enabled = true) {
	return useQuery(
		orpc.xReadings.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30_000,
		})
	)
}

export function useXReadingQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.xReadings.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30_000,
	})
}

export function useGenerateXReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.xReadings.generate.mutationOptions({
			onSuccess: async () => invalidateXReadingQueries(queryClient),
		})
	)
}

export function useReviewXReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.xReadings.review.mutationOptions({
			onSuccess: async () => invalidateXReadingQueries(queryClient),
		})
	)
}

export function useUpdateXReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.xReadings.update.mutationOptions({
			onSuccess: async () => invalidateXReadingQueries(queryClient),
		})
	)
}

export function usePrintXReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.xReadings.print.mutationOptions({
			onSuccess: async () => invalidateXReadingQueries(queryClient),
		})
	)
}

export function useExportXReadingMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.xReadings.export.mutationOptions({
			onSuccess: async () => invalidateXReadingQueries(queryClient),
		})
	)
}
