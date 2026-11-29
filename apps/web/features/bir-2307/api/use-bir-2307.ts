"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useAuth } from "@/services/better-auth/context/auth-provider"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"

export type Bir2307Direction = "sales" | "purchases"
export type Bir2307Record = V1Outputs["birForms"]["ewtGet"]
export type Bir2307AutofillGroup = V1Outputs["birForms"]["ewtAutofill"]["groups"][number]
export type Bir2307Source = V1Outputs["birForms"]["ewtSources"]["sources"][number]
export type Bir2307BookLine = V1Outputs["birForms"]["ewtBookLines"]["lines"][number]
export type Bir2307BookAllocation = NonNullable<
	V1Inputs["birForms"]["ewtPrefill"]["bookAllocations"]
>[number]

function useIdentity() {
	const workspace = useRealtimeWorkspace()
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	return {
		workspace,
		actorId,
		enabled: Boolean(workspace?.companyId && actorId && !isLoading && workspace.userId === actorId),
	}
}

export function useBir2307List(direction: Bir2307Direction) {
	const identity = useIdentity()
	const options = orpc.birForms.ewtList.queryOptions({ input: { direction }, staleTime: 20_000 })
	return useQuery({
		...options,
		queryKey: [...options.queryKey, identity.actorId, identity.workspace?.companyId],
		enabled: identity.enabled,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useBir2307Detail(direction: Bir2307Direction, id: number | null, enabled: boolean) {
	const identity = useIdentity()
	const options = orpc.birForms.ewtGet.queryOptions({
		input: { direction, id: id ?? 0 },
		staleTime: 0,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, identity.actorId, identity.workspace?.companyId],
		enabled: identity.enabled && enabled && id !== null,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useBir2307Sources(input: V1Inputs["birForms"]["ewtSources"], enabled: boolean) {
	const identity = useIdentity()
	const options = orpc.birForms.ewtSources.queryOptions({ input, staleTime: 15_000 })
	return useQuery({
		...options,
		queryKey: [...options.queryKey, identity.actorId, identity.workspace?.companyId],
		enabled: identity.enabled && enabled,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useBir2307Autofill(input: V1Inputs["birForms"]["ewtAutofill"], enabled: boolean) {
	const identity = useIdentity()
	const options = orpc.birForms.ewtAutofill.queryOptions({ input, staleTime: 0 })
	return useQuery({
		...options,
		queryKey: [...options.queryKey, identity.actorId, identity.workspace?.companyId],
		enabled: identity.enabled && enabled,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useBir2307BookLines(input: V1Inputs["birForms"]["ewtBookLines"], enabled: boolean) {
	const identity = useIdentity()
	const options = orpc.birForms.ewtBookLines.queryOptions({ input, staleTime: 0 })
	return useQuery({
		...options,
		queryKey: [...options.queryKey, identity.actorId, identity.workspace?.companyId],
		enabled: identity.enabled && enabled,
		retry: false,
		refetchOnWindowFocus: false,
	})
}

export function useBir2307Mutations() {
	const client = useQueryClient()
	const refresh = () => client.invalidateQueries({ queryKey: orpc.birForms.key() })
	return {
		prefill: useMutation(
			orpc.birForms.ewtPrefill.mutationOptions({ meta: { toast: { silent: true } } })
		),
		save: useMutation(
			orpc.birForms.ewtSave.mutationOptions({
				meta: { toast: { silent: true } },
				onSuccess: refresh,
			})
		),
		status: useMutation(
			orpc.birForms.ewtStatus.mutationOptions({
				meta: { toast: { silent: true } },
				onSuccess: refresh,
			})
		),
		output: useMutation(
			orpc.birForms.ewtOutput.mutationOptions({
				meta: { toast: { silent: true } },
				onSuccess: refresh,
			})
		),
	}
}
