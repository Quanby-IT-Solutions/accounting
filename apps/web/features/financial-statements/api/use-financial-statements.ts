"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useAuth } from "@/services/better-auth/context/auth-provider"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"

export type FinancialStatementRun = V1Outputs["financialStatements"]["list"][number]
export type FinancialStatementRunDetail = V1Outputs["financialStatements"]["get"]
export type FinancialStatementLine = FinancialStatementRunDetail["lines"][number]
export type FinancialStatementAnnotation = FinancialStatementRunDetail["annotations"][number]
export type FinancialStatementExport = V1Outputs["financialStatements"]["export"]

export type FinancialStatementListInput = V1Inputs["financialStatements"]["list"]
export type FinancialStatementGenerateInput = V1Inputs["financialStatements"]["generate"]
export type FinancialStatementPreviewInput = V1Inputs["financialStatements"]["preview"]
export type FinancialStatementDocumentPreviewInput =
	V1Inputs["financialStatements"]["previewDocument"]
export type FinancialStatementDocumentArtifact = V1Outputs["financialStatements"]["previewDocument"]
export type FinancialStatementPreview = V1Outputs["financialStatements"]["preview"]
export type FinancialStatementReviewInput = V1Inputs["financialStatements"]["review"]
export type FinancialStatementApproveInput = V1Inputs["financialStatements"]["approve"]
export type FinancialStatementReopenInput = V1Inputs["financialStatements"]["reopen"]
export type FinancialStatementArchiveInput = V1Inputs["financialStatements"]["archive"]
export type FinancialStatementAnnotateInput = V1Inputs["financialStatements"]["annotate"]
export type FinancialStatementExportInput = V1Inputs["financialStatements"]["export"]

async function invalidateFinancialStatementQueries(queryClient: ReturnType<typeof useQueryClient>) {
	await queryClient.invalidateQueries({ queryKey: orpc.financialStatements.key() })
	await queryClient.invalidateQueries({ queryKey: financialStatementRunDetailKey() })
}

const FINANCIAL_STATEMENT_CACHE_TIME = 10 * 60 * 1000
const financialStatementRunDetailKey = (id?: number | null) =>
	id ? ["financial-statements", "run-detail", id] : ["financial-statements", "run-detail"]

function useStatementScope() {
	const workspace = useRealtimeWorkspace()
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	return {
		key: [actorId, workspace?.companyId],
		enabled: Boolean(actorId && workspace?.companyId && workspace.userId === actorId && !isLoading),
	}
}

export function useFinancialStatementRunsQuery(
	input?: FinancialStatementListInput,
	enabled = true
) {
	const scope = useStatementScope()
	const options = orpc.financialStatements.list.queryOptions({
		input: input ?? {},
		staleTime: FINANCIAL_STATEMENT_CACHE_TIME,
		gcTime: FINANCIAL_STATEMENT_CACHE_TIME,
		refetchOnWindowFocus: false,
		refetchOnReconnect: true,
		retry: 1,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, ...scope.key],
		enabled: enabled && scope.enabled,
	})
}

export function useFinancialStatementRunQuery(id: number | null, enabled = true) {
	const scope = useStatementScope()
	const options = orpc.financialStatements.get.queryOptions({
		input: { id: id ?? 0 },
		staleTime: FINANCIAL_STATEMENT_CACHE_TIME,
		gcTime: FINANCIAL_STATEMENT_CACHE_TIME,
		refetchOnWindowFocus: false,
		refetchOnReconnect: true,
		retry: 1,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, ...scope.key],
		enabled: enabled && scope.enabled && id !== null && id > 0,
	})
}

export function useGenerateFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.generate.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useReviewFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.review.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useApproveFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.approve.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useReopenFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.reopen.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useArchiveFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.archive.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useAnnotateFinancialStatementMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.financialStatements.annotate.mutationOptions({
			onSuccess: async () => invalidateFinancialStatementQueries(queryClient),
		})
	)
}

export function useExportFinancialStatementMutation() {
	return useMutation(orpc.financialStatements.export.mutationOptions())
}

export function usePreviewFinancialStatementExportMutation() {
	return useMutation(orpc.financialStatements.previewExport.mutationOptions())
}

export function usePreviewFinancialStatementQuery(
	input: FinancialStatementPreviewInput | null,
	enabled = true
) {
	const scope = useStatementScope()
	const options = orpc.financialStatements.preview.queryOptions({
		input: input ?? {
			statementType: "income_statement",
			periodId: 1,
		},
		staleTime: 30 * 1000,
		gcTime: FINANCIAL_STATEMENT_CACHE_TIME,
		refetchOnWindowFocus: false,
		refetchOnReconnect: true,
		retry: 1,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, ...scope.key],
		enabled: enabled && scope.enabled && input !== null,
	})
}

export function usePreviewFinancialStatementDocumentMutation() {
	return useMutation(orpc.financialStatements.previewDocument.mutationOptions())
}
