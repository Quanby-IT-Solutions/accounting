"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useIiruspReportsQuery() {
	return useQuery(orpc.iiruspReports.list.queryOptions())
}

export function useCreateIiruspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.iiruspReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.iiruspReports.key() })
			},
		}),
	)
}

export function useUpdateIiruspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.iiruspReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.iiruspReports.key() })
			},
		}),
	)
}

export function useDeleteIiruspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.iiruspReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.iiruspReports.key() })
			},
		}),
	)
}
