"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRspiReportsQuery() {
	return useQuery(orpc.rspiReports.list.queryOptions())
}

export function useCreateRspiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rspiReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rspiReports.key() })
			},
		}),
	)
}

export function useUpdateRspiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rspiReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rspiReports.key() })
			},
		}),
	)
}

export function useDeleteRspiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rspiReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rspiReports.key() })
			},
		}),
	)
}
