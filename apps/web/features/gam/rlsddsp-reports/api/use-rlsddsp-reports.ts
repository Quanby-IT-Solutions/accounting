"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRlsddspReportsQuery() {
	return useQuery(orpc.rlsddspReports.list.queryOptions())
}

export function useCreateRlsddspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rlsddspReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rlsddspReports.key() })
			},
		}),
	)
}

export function useUpdateRlsddspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rlsddspReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rlsddspReports.key() })
			},
		}),
	)
}

export function useDeleteRlsddspReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.rlsddspReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.rlsddspReports.key() })
			},
		}),
	)
}
