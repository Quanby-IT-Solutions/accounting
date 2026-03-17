"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRrspReportsQuery() {
	return useQuery(orpc.rrspReports.list.queryOptions())
}

export function useCreateRrspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rrspReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rrspReports.key() })
			},
		}),
	)
}

export function useUpdateRrspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rrspReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rrspReports.key() })
			},
		}),
	)
}

export function useDeleteRrspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rrspReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rrspReports.key() })
			},
		}),
	)
}