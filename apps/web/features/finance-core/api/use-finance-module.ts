"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import type { FinanceContractKey } from "../finance-config"

type FinanceModuleProcedures = {
	list: typeof orpc.budgetProposals.list
	get: typeof orpc.budgetProposals.get
	create: typeof orpc.budgetProposals.create
	update: typeof orpc.budgetProposals.update
	setStatus: typeof orpc.budgetProposals.setStatus
	delete: typeof orpc.budgetProposals.delete
	key: typeof orpc.budgetProposals.key
}

const FINANCE_PROCEDURES: Record<FinanceContractKey, FinanceModuleProcedures> = {
	budgetProposals: orpc.budgetProposals,
	budgetAllocations: orpc.budgetAllocations,
	fundReleases: orpc.fundReleases,
	revenueCollections: orpc.revenueCollections,
	expenditureReports: orpc.expenditureReports,
	auditReports: orpc.auditReports,
}

function getProcedures(moduleKey: FinanceContractKey) {
	return FINANCE_PROCEDURES[moduleKey]
}

export type FinanceRecord = V1Outputs["budgetProposals"]["list"][number]
export type FinanceLineItem = FinanceRecord["lineItems"][number]
export type FinanceStatus = FinanceRecord["status"]
export type FinanceQuarter = FinanceLineItem["quarter"]
export type FinanceListInput = V1Inputs["budgetProposals"]["list"]
export type FinanceCreateInput = V1Inputs["budgetProposals"]["create"]
export type FinanceUpdateInput = V1Inputs["budgetProposals"]["update"]

export function useFinanceModuleRecordsQuery(
	moduleKey: FinanceContractKey,
	input?: FinanceListInput,
	enabled = true
) {
	const procedures = getProcedures(moduleKey)
	return useQuery(
		procedures.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateFinanceRecordMutation(moduleKey: FinanceContractKey) {
	const queryClient = useQueryClient()
	const procedures = getProcedures(moduleKey)
	return useMutation(
		procedures.create.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: procedures.key() })
			},
		})
	)
}

export function useUpdateFinanceRecordMutation(moduleKey: FinanceContractKey) {
	const queryClient = useQueryClient()
	const procedures = getProcedures(moduleKey)
	return useMutation(
		procedures.update.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: procedures.key() })
			},
		})
	)
}

export function useSetFinanceStatusMutation(moduleKey: FinanceContractKey) {
	const queryClient = useQueryClient()
	const procedures = getProcedures(moduleKey)
	return useMutation(
		procedures.setStatus.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: procedures.key() })
			},
		})
	)
}

export function useDeleteFinanceRecordMutation(moduleKey: FinanceContractKey) {
	const queryClient = useQueryClient()
	const procedures = getProcedures(moduleKey)
	return useMutation(
		procedures.delete.mutationOptions({
			onSuccess: () => {
				void queryClient.invalidateQueries({ queryKey: procedures.key() })
			},
		})
	)
}
