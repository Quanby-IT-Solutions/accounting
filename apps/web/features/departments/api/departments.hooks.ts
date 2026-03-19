"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export function useDepartmentsQuery(search?: string) {
	return useQuery(
		orpc.departments.list.queryOptions({
			input: search ? { search } : {},
			staleTime: 60 * 1000,
		}),
	)
}

export function useCreateDepartmentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.departments.create.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.departments.key() })
			},
		}),
	)
}

export function useUpdateDepartmentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.departments.update.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.departments.key() })
			},
		}),
	)
}

export function useDeleteDepartmentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.departments.delete.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({ queryKey: orpc.departments.key() })
			},
		}),
	)
}
