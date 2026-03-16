import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export const itemKeys = {
	all: ["items"] as const,
	lists: () => [...itemKeys.all, "list"] as const,
	list: (search?: string) => [...itemKeys.lists(), { search }] as const,
	details: () => [...itemKeys.all, "detail"] as const,
	detail: (id: number) => [...itemKeys.details(), id] as const,
}

export function useItemsQuery(search?: string) {
	return useQuery({
		queryKey: itemKeys.list(search),
		queryFn: async () => {
			const { data } = await orpc.v1.items.list.query({ search })
			return data
		},
	})
}

export function useItemQuery(id: number) {
	return useQuery({
		queryKey: itemKeys.detail(id),
		queryFn: async () => {
			const { data } = await orpc.v1.items.get.query({ id })
			return data
		},
		enabled: !!id,
	})
}

export function useCreateItemMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: {
			stockNo: string
			description: string
			unit: string
			category: "Supplies" | "Semi-Expendable" | "PPE"
			estimatedUsefulLifeMonths?: number
		}) => {
			const { data } = await orpc.v1.items.create.mutate(input)
			return data
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: itemKeys.lists() })
		},
	})
}

export function useUpdateItemMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: {
			id: number
			stockNo?: string
			description?: string
			unit?: string
			category?: "Supplies" | "Semi-Expendable" | "PPE"
			estimatedUsefulLifeMonths?: number | null
		}) => {
			const { data } = await orpc.v1.items.update.mutate(input)
			return data
		},
		onSuccess: (_data, variables) => {
			void queryClient.invalidateQueries({ queryKey: itemKeys.lists() })
			void queryClient.invalidateQueries({ queryKey: itemKeys.detail(variables.id) })
		},
	})
}

export function useDeleteItemMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: { id: number }) => {
			await orpc.v1.items.delete.mutate(input)
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: itemKeys.lists() })
		},
	})
}
