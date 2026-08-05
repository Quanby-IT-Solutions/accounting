"use client"

import { useQuery } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type AccountingAuditEvent = V1Outputs["accountingAudit"]["list"][number]

export function useAccountingAuditQuery(
	input?: V1Inputs["accountingAudit"]["list"],
	enabled = true
) {
	return useQuery(
		orpc.accountingAudit.list.queryOptions({ input: input ?? {}, enabled, staleTime: 15_000 })
	)
}
