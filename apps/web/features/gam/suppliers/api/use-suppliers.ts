import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"

export const supplierKeys = {
	all: ["suppliers"] as const,
	lists: () => [...supplierKeys.all, "list"] as const,
	list: (params?: { search?: string; status?: string; category?: string }) =>
		[...supplierKeys.lists(), params] as const,
	detail: (id: number) => [...supplierKeys.all, "detail", id] as const,
}

export function useSuppliersQuery(params?: {
	search?: string
	status?: string
	category?: string
}) {
	return useQuery({
		...orpc.suppliers.list.queryOptions({ input: params ?? {} }),
		staleTime: 30 * 1000,
	})
}

export function useSupplierQuery(id: number) {
	return useQuery({
		...orpc.suppliers.get.queryOptions({ input: { id } }),
		enabled: id > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateSupplierMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		...orpc.suppliers.create.mutationOptions(),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: orpc.suppliers.list.key() })
		},
	})
}

export function useUpdateSupplierMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		...orpc.suppliers.update.mutationOptions(),
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.list.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.get.key() }),
			])
		},
	})
}

export function useDeleteSupplierMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		...orpc.suppliers.delete.mutationOptions(),
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.list.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.get.key() }),
			])
		},
	})
}
