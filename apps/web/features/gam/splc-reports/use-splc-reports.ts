"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useSplcReportsQuery() {
	return useQuery(orpc.splcReports.list.queryOptions())
}

export function useCreateSplcReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.splcReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.splcReports.key() })
			},
		}),
	)
}

export function useUpdateSplcReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.splcReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.splcReports.key() })
			},
		}),
	)
}

export function useDeleteSplcReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.splcReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.splcReports.key() })
			},
		}),
	)
}
