"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type AccountingAuditEvent = V1Outputs["accountingAudit"]["list"][number]

export function useAccountingAuditQuery(
	input?: V1Inputs["accountingAudit"]["list"],
	enabled = true
) {
	return useQuery({
		...orpc.accountingAudit.list.queryOptions({ input: input ?? {}, enabled, staleTime: 15_000 }),
		retry: false,
	})
}

export function useAccountingAuditExportMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.accountingAudit.export.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.accountingAudit.key() }),
		})
	)
}

export function useRecordAccountingAuditOutputMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.accountingAudit.recordOutput.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.accountingAudit.key() }),
		})
	)
}
