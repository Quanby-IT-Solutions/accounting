"use client"

import { useQuery } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { AppRole } from "@repo/contracts"
import type { V1Inputs } from "@/services/orpc/contract-types"

type DashboardRole = V1Inputs["dashboard"]["roleSnapshot"]["role"]

export function useDashboardRoleSnapshotQuery(role: AppRole | DashboardRole, enabled = true) {
	return useQuery({
		...orpc.dashboard.roleSnapshot.queryOptions({
			input: { role: role as DashboardRole },
		}),
		enabled,
	})
}
