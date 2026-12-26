"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type AccountingAuditEvent = Omit<
	V1Outputs["accountingAudit"]["page"]["rows"][number],
	"sourceInvoiceId"
>
export type AccountingAuditQueryField = NonNullable<
	V1Inputs["accountingAudit"]["searchPage"]["queryField"]
>

type AccountingAuditQuery = Pick<
	V1Inputs["accountingAudit"]["searchPage"],
	"dateFrom" | "dateTo" | "query" | "queryField"
> & {
	limit?: number
	offset?: number
}

export function readAccountingAuditPage({ query, queryField, ...page }: AccountingAuditQuery) {
	return query
		? orpc.accountingAudit.searchPage.call({ ...page, query, queryField })
		: orpc.accountingAudit.page.call(page)
}

export function useAccountingAuditQuery(input: AccountingAuditQuery, enabled = true) {
	const { query, queryField, ...page } = input
	return useQuery({
		...(query
			? orpc.accountingAudit.searchPage.queryOptions({
					input: { ...page, query, queryField },
					gcTime: 0,
				})
			: orpc.accountingAudit.page.queryOptions({ input: page })),
		enabled,
		staleTime: 15_000,
		retry: false,
	})
}

export function useAccountingAuditEventQuery(id: number, enabled: boolean) {
	return useQuery({
		...orpc.accountingAudit.get.queryOptions({ input: { id } }),
		enabled,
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
