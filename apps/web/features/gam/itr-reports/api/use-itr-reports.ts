"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useItrReportsQuery() {
	return useQuery(orpc.itrReports.list.queryOptions())
}

export function useCreateItrReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.itrReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.itrReports.key() })
			},
		}),
	)
}

export function useUpdateItrReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.itrReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.itrReports.key() })
			},
		}),
	)
}

export function useDeleteItrReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.itrReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.itrReports.key() })
			},
		}),
	)
}
