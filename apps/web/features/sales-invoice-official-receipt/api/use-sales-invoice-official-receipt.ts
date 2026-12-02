"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export type SalesInvoice = V1Outputs["salesInvoices"]["list"][number]
export type SalesInvoiceListInput = V1Inputs["salesInvoices"]["list"]
export type CreateSalesInvoiceInput = V1Inputs["salesInvoices"]["create"]
export type UpdateSalesInvoiceInput = V1Inputs["salesInvoices"]["update"]
export type RecordSalesPaymentInput = V1Inputs["salesInvoices"]["recordPayment"]
export type RecordSalesInvoicePrintInput = V1Inputs["salesInvoices"]["recordPrint"]
export type RecordQlegalPlatformFeeInput = V1Inputs["salesInvoices"]["recordQlegalPlatformFee"]
export type RecordQlegalSalesInvoiceInput = V1Inputs["salesInvoices"]["recordQlegalSalesInvoice"]
export type ReceiptTemplate = V1Outputs["salesInvoices"]["getTemplate"]
export type UpdateReceiptTemplateInput = V1Inputs["salesInvoices"]["updateTemplate"]
export type ReceiptTemplateType = ReceiptTemplate["templateType"]

async function invalidateSalesInvoiceQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await invalidateAccountingPostingQueries(queryClient)
}

export function useSalesInvoicesQuery(input?: SalesInvoiceListInput, enabled = true) {
	return useQuery(
		orpc.salesInvoices.list.queryOptions({
			input: input ?? {},
			enabled,
			staleTime: 30 * 1000,
		})
	)
}

export function useSalesInvoiceQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.salesInvoices.get.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30 * 1000,
	})
}

export function useSalesInvoicePreviewQuery(id: number | null, enabled = true) {
	return useQuery({
		...orpc.salesInvoices.preview.queryOptions({ input: { id: id ?? 0 } }),
		enabled: enabled && typeof id === "number" && id > 0,
		staleTime: 30 * 1000,
	})
}

export function useReceiptTemplateQuery(
	companyId: string,
	enabled = true,
	templateType: ReceiptTemplateType = "vat_invoice"
) {
	return useQuery({
		...orpc.salesInvoices.getTemplate.queryOptions({ input: { companyId, templateType } }),
		enabled: enabled && companyId.trim().length > 0,
		staleTime: 30 * 1000,
	})
}

export function useCreateSalesInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.create.mutationOptions({
			retry: false,
			networkMode: "always",
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useUpdateSalesInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.update.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function usePostSalesInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.post.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useRecordSalesPaymentMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.recordPayment.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useRecordSalesInvoicePrintMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.recordPrint.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useRecordQlegalPlatformFeeMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.recordQlegalPlatformFee.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useRecordQlegalSalesInvoiceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.recordQlegalSalesInvoice.mutationOptions({
			onSuccess: async () => invalidateSalesInvoiceQueries(queryClient),
		})
	)
}

export function useUpdateReceiptTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.salesInvoices.updateTemplate.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({ queryKey: orpc.salesInvoices.key() })
			},
		})
	)
}
