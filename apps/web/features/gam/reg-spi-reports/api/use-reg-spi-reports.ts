"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useRegSpiReportsQuery() {
	return useQuery(orpc.regSpiReports.list.queryOptions())
}

export function useCreateRegSpiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.regSpiReports.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.regSpiReports.key() })
			},
		}),
	)
}

export function useUpdateRegSpiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.regSpiReports.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.regSpiReports.key() })
			},
		}),
	)
}

export function useDeleteRegSpiReportMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.regSpiReports.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.regSpiReports.key() })
			},
		}),
	)
}
