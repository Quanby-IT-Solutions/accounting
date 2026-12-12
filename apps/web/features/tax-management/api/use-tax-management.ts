"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type TaxType = V1Outputs["taxManagement"]["taxTypes"]["list"][number]
export type TaxTemplate = V1Outputs["taxManagement"]["taxTemplates"]["list"][number]
export type TaxComputationRecord = V1Outputs["taxManagement"]["taxComputations"]["list"][number]
export type TaxComputationResult = V1Outputs["taxManagement"]["taxComputations"]["create"]
export type TaxValidationIssue = TaxComputationResult["validationIssues"][number]

export type TaxTypeListInput = V1Inputs["taxManagement"]["taxTypes"]["list"]
export type CreateTaxTypeInput = V1Inputs["taxManagement"]["taxTypes"]["create"]
export type UpdateTaxTypeInput = V1Inputs["taxManagement"]["taxTypes"]["update"]

export type TaxTemplateListInput = V1Inputs["taxManagement"]["taxTemplates"]["list"]
export type CreateTaxTemplateInput = V1Inputs["taxManagement"]["taxTemplates"]["create"]
export type UpdateTaxTemplateInput = V1Inputs["taxManagement"]["taxTemplates"]["update"]

export type TaxComputationListInput = V1Inputs["taxManagement"]["taxComputations"]["list"]
export type CreateTaxComputationInput = V1Inputs["taxManagement"]["taxComputations"]["create"]
export type SetTaxComputationStatusInput = V1Inputs["taxManagement"]["taxComputations"]["setStatus"]
export type AmendTaxComputationInput = V1Inputs["taxManagement"]["taxComputations"]["amend"]
export type ExportTaxComputationsInput = V1Inputs["taxManagement"]["taxComputations"]["export"]
export type TaxComputationExport = V1Outputs["taxManagement"]["taxComputations"]["export"]
export type CanonicalTaxSource = V1Outputs["taxManagement"]["sourceLines"]["list"]["lines"][number]

export type CanonicalTaxSourceFilter = V1Inputs["taxManagement"]["sourceLines"]["list"]

export function useCanonicalTaxSourcesQuery(input: CanonicalTaxSourceFilter) {
	return useQuery(
		orpc.taxManagement.sourceLines.list.queryOptions({
			input,
			enabled: /^\d{4}-(0[1-9]|1[0-2])$/.test(input.period),
			staleTime: 0,
		})
	)
}

export function useExportTaxReconciliationMutation() {
	return useMutation(orpc.taxManagement.sourceLines.exportReconciliation.mutationOptions())
}

export function useAssignCanonicalTaxSourceMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.sourceLines.assign.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

async function invalidateTaxManagementQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.taxManagement.key() })
}

export function useTaxTypesQuery(input?: TaxTypeListInput, enabled = true) {
	return useQuery(
		orpc.taxManagement.taxTypes.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateTaxTypeMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTypes.create.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useUpdateTaxTypeMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTypes.update.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useDeleteTaxTypeMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTypes.delete.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useTaxTemplatesQuery(input?: TaxTemplateListInput, enabled = true) {
	return useQuery(
		orpc.taxManagement.taxTemplates.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateTaxTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTemplates.create.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useUpdateTaxTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTemplates.update.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useDeleteTaxTemplateMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxTemplates.delete.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useTaxComputationsQuery(input?: TaxComputationListInput, enabled = true) {
	return useQuery(
		orpc.taxManagement.taxComputations.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}

export function useCreateTaxComputationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxComputations.create.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useSetTaxComputationStatusMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxComputations.setStatus.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useAmendTaxComputationMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.taxManagement.taxComputations.amend.mutationOptions({
			onSuccess: async () => invalidateTaxManagementQueries(queryClient),
		})
	)
}

export function useExportTaxComputationsMutation() {
	return useMutation(orpc.taxManagement.taxComputations.export.mutationOptions())
}
