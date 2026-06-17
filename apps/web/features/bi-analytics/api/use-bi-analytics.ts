"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type BiDashboard = V1Outputs["biDashboard"]["get"]
export type BiDashboardExportInput = V1Inputs["biDashboard"]["export"]
export type BiDashboardWidget = V1Outputs["biDashboardWidgets"]["list"][number]
export type BiKpiSnapshot = V1Outputs["biKpis"]["list"][number]
export type BiAnnotation = V1Outputs["biAnnotations"]["list"][number]

export type BiDashboardInput = V1Inputs["biDashboard"]["get"]
export type BiDashboardWidgetListInput = V1Inputs["biDashboardWidgets"]["list"]
export type BiDashboardWidgetCreateInput = V1Inputs["biDashboardWidgets"]["create"]
export type BiDashboardWidgetUpdateInput = V1Inputs["biDashboardWidgets"]["update"]
export type BiKpiListInput = V1Inputs["biKpis"]["list"]
export type BiKpiCreateInput = V1Inputs["biKpis"]["create"]
export type BiKpiUpdateInput = V1Inputs["biKpis"]["update"]
export type BiAnnotationListInput = V1Inputs["biAnnotations"]["list"]
export type BiAnnotationCreateInput = V1Inputs["biAnnotations"]["create"]
export type BiAnnotationUpdateInput = V1Inputs["biAnnotations"]["update"]

async function parseApiResponse<T>(response: Response, fallback: string): Promise<T> {
	const body = (await response.json().catch(() => null)) as unknown

	if (!response.ok) {
		const errorBody = body && typeof body === "object" ? body : null
		const message =
			errorBody && "message" in errorBody && typeof errorBody.message === "string"
				? errorBody.message
				: errorBody && "error" in errorBody && typeof errorBody.error === "string"
					? errorBody.error
					: fallback
		throw new Error(message)
	}

	if (body && typeof body === "object" && "data" in body && body.data !== undefined) {
		return body.data as T
	}

	return body as T
}

async function updateBiDashboardWidget(
	input: BiDashboardWidgetUpdateInput
): Promise<BiDashboardWidget> {
	const { id, ...body } = input
	const response = await fetch(`/api/v1/bi-analytics/widgets/${id}`, {
		method: "PATCH",
		credentials: "include",
		headers: {
			"Accept": "application/json",
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	})

	return parseApiResponse<BiDashboardWidget>(response, "Failed to update dashboard widget.")
}

async function invalidateBiAnalyticsQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.biDashboard.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.biDashboardWidgets.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.biKpis.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.biAnnotations.key() }),
	])
}

export function useBiDashboardQuery(input?: BiDashboardInput, enabled = true) {
	return useQuery(
		orpc.biDashboard.get.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useExportBiDashboardMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biDashboard.export.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({ queryKey: orpc.biDashboard.key() })
			},
		})
	)
}

export function useBiDashboardWidgetsQuery(input?: BiDashboardWidgetListInput, enabled = true) {
	return useQuery(
		orpc.biDashboardWidgets.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateBiDashboardWidgetMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biDashboardWidgets.create.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useUpdateBiDashboardWidgetMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: updateBiDashboardWidget,
		onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
	})
}

export function useDeleteBiDashboardWidgetMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biDashboardWidgets.delete.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useBiKpisQuery(input?: BiKpiListInput, enabled = true) {
	return useQuery(
		orpc.biKpis.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateBiKpiMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biKpis.create.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useUpdateBiKpiMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biKpis.update.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useDeleteBiKpiMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biKpis.delete.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useBiAnnotationsQuery(input?: BiAnnotationListInput, enabled = true) {
	return useQuery(
		orpc.biAnnotations.list.queryOptions({
			input: input ?? {},
			staleTime: 15 * 1000,
			enabled,
		})
	)
}

export function useCreateBiAnnotationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biAnnotations.create.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useUpdateBiAnnotationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biAnnotations.update.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}

export function useDeleteBiAnnotationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.biAnnotations.delete.mutationOptions({
			onSuccess: async () => invalidateBiAnalyticsQueries(queryClient),
		})
	)
}
