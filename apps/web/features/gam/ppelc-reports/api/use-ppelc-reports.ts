"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export const ppelcReportsKeys = {
	all: ["ppelcReports"] as const,
	lists: () => [...ppelcReportsKeys.all, "list"] as const,
	list: (filters: string) => [...ppelcReportsKeys.lists(), { filters }] as const,
	details: () => [...ppelcReportsKeys.all, "detail"] as const,
	detail: (id: string) => [...ppelcReportsKeys.details(), id] as const,
}

export function usePpelcReportsQuery() {
	return useQuery(orpc.ppelcReports.list.queryOptions())
}

export function usePpelcReportQuery(id: string) {
	return useQuery(
		orpc.ppelcReports.get.queryOptions({
			input: { id },
			enabled: !!id,
		})
	)
}

export function useCreatePpelcReportMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.ppelcReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.ppelcReports.key() })
			},
		})
	)
}

export function useUpdatePpelcReportMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.ppelcReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.ppelcReports.key() })
			},
		})
	)
}

export function useDeletePpelcReportMutation() {
	const queryClient = useQueryClient()

	return useMutation(
		orpc.ppelcReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.ppelcReports.key() })
			},
		})
	)
}
