import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"

export type SupplierBirDocument = Pick<
	V1Outputs["suppliers"]["list"][number],
	"bir2303Key" | "bir2303FileName" | "bir2303MimeType" | "bir2303Url"
>

export async function uploadSupplierBir2303({
	id,
	file,
}: {
	id: number
	file: File
}): Promise<SupplierBirDocument> {
	const body = new FormData()
	body.append("file", file)
	const response = await fetch(`/api/v1/suppliers/${id}/bir2303`, {
		method: "POST",
		credentials: "include",
		body,
	})
	const result = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(getApiErrorMessage(result, "Unable to upload the BIR registration document."))
	if (result?.id !== id || !result.bir2303Key || !result.bir2303FileName || !result.bir2303Url)
		throw new Error("The upload response did not include the saved document. Please try again.")
	return result as SupplierBirDocument
}

export function useUploadSupplierBir2303Mutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: uploadSupplierBir2303,
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.list.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.suppliers.get.key() }),
			])
		},
	})
}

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
