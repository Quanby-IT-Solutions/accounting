"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRpciReportsQuery() {
	return useQuery(orpc.rpciReports.list.queryOptions())
}

export function useCreateRpciReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpciReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpciReports.key() })
			},
		}),
	)
}

export function useUpdateRpciReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpciReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpciReports.key() })
			},
		}),
	)
}

export function useDeleteRpciReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rpciReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rpciReports.key() })
			},
		}),
	)
}
