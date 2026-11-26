"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useAuth } from "@/services/better-auth/context/auth-provider"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type BirReport = V1Outputs["birReports"]["list"][number]
export type BirReportDetail = V1Outputs["birReports"]["get"]
export type BirFormRecord = V1Outputs["birForms"]["list"][number]
export type Bir2550QPreview = V1Outputs["birReports"]["preview2550Q"]

export function use2550QPreviewQuery(
	input: V1Inputs["birReports"]["preview2550Q"],
	enabled = true
) {
	return useQuery(orpc.birReports.preview2550Q.queryOptions({ input, enabled, staleTime: 15_000 }))
}

export type Bir0619EPreview = V1Outputs["birForms"]["preview0619E"]
export type Bir1601EQPreview = V1Outputs["birForms"]["preview1601EQ"]

// Never fetched; it keeps the query options typed while the period is still empty.
const PLACEHOLDER_0619E_INPUT: V1Inputs["birForms"]["preview0619E"] = {
	formType: "0619E",
	taxableYear: 2000,
	taxablePeriod: "01",
}

export function use0619EPreviewQuery(
	input: V1Inputs["birForms"]["preview0619E"] | null,
	enabled = true
) {
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	const options = orpc.birForms.preview0619E.queryOptions({
		input: input ?? PLACEHOLDER_0619E_INPUT,
		enabled: enabled && Boolean(input) && !isLoading && Boolean(actorId),
		staleTime: 15_000,
	})
	return useQuery({
		...options,
		// Penalty figures must never leak across signed-in accounts on this device.
		queryKey: [...options.queryKey, { actorId: actorId ?? null }],
	})
}

export type Bir1601EQPreviewInput = V1Inputs["birForms"]["preview1601EQ"]

const PLACEHOLDER_1601EQ_INPUT: V1Inputs["birForms"]["preview1601EQ"] = {
	formType: "1601EQ",
	taxableYear: 2000,
	taxablePeriod: "Q1",
}

export type Bir1604EPreview = V1Outputs["birForms"]["preview1604E"]

export type Bir1604EPreviewInput = V1Inputs["birForms"]["preview1604E"]

const PLACEHOLDER_1604E_INPUT: V1Inputs["birForms"]["preview1604E"] = {
	formType: "1604E",
	taxableYear: 2000,
	taxablePeriod: "ANNUAL",
}

export function use1604EPreviewQuery(
	input: V1Inputs["birForms"]["preview1604E"] | null,
	enabled = true
) {
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	const options = orpc.birForms.preview1604E.queryOptions({
		input: input ?? PLACEHOLDER_1604E_INPUT,
		enabled: enabled && Boolean(input) && !isLoading && Boolean(actorId),
		staleTime: 15_000,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, { actorId: actorId ?? null }],
	})
}

export function use1601EQPreviewQuery(
	input: V1Inputs["birForms"]["preview1601EQ"] | null,
	enabled = true
) {
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	const options = orpc.birForms.preview1601EQ.queryOptions({
		input: input ?? PLACEHOLDER_1601EQ_INPUT,
		enabled: enabled && Boolean(input) && !isLoading && Boolean(actorId),
		staleTime: 15_000,
	})
	return useQuery({
		...options,
		queryKey: [...options.queryKey, { actorId: actorId ?? null }],
	})
}

export function useBirReportsQuery(input?: V1Inputs["birReports"]["list"], enabled = true) {
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	const options = orpc.birReports.list.queryOptions({ input: input ?? {}, staleTime: 30_000 })
	return useQuery({
		...options,
		// Reports must stay isolated when a different account signs in on this device.
		queryKey: [...options.queryKey, { actorId: actorId ?? null }],
		enabled: enabled && !isLoading && Boolean(actorId),
	})
}

export function useBirReportQuery(id: number | null) {
	return useQuery(
		orpc.birReports.get.queryOptions({ input: { id: id ?? 0 }, enabled: Boolean(id) })
	)
}

export function useGenerateBirReportMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birReports.generate.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.birReports.key() }),
		})
	)
}

export function useSetBirReportStatusMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birReports.setStatus.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.birReports.key() }),
		})
	)
}

export function useReviewBirReportMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birReports.review.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.birReports.key() }),
		})
	)
}

export function useFinalizeBirReportMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birReports.finalize.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.birReports.key() }),
		})
	)
}

export function useExportBirReportMutation() {
	return useMutation(orpc.birReports.export.mutationOptions())
}

export function useRecordBirReportOutputMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birReports.recordOutput.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.birReports.key() }),
		})
	)
}

export function useBirFormsQuery(input?: V1Inputs["birForms"]["list"], enabled = true) {
	const { session, isLoading } = useAuth()
	const actorId = session?.user?.id
	const options = orpc.birForms.list.queryOptions({ input: input ?? {}, staleTime: 30_000 })
	return useQuery({
		...options,
		// An account change must never briefly render another company's cached forms.
		queryKey: [...options.queryKey, { actorId: actorId ?? null }],
		enabled: enabled && !isLoading && Boolean(actorId),
	})
}

export function useSaveBirFormMutation(silent = false) {
	const client = useQueryClient()
	return useMutation(
		orpc.birForms.save.mutationOptions({
			meta: { toast: { silent } },
			onSuccess: () => client.invalidateQueries({ queryKey: ["orpc", "birForms"] }),
		})
	)
}

export function usePrefillBirFormMutation(silent = false) {
	return useMutation(orpc.birForms.prefill.mutationOptions({ meta: { toast: { silent } } }))
}

export function useDeleteBirFormMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birForms.delete.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: ["orpc", "birForms"] }),
		})
	)
}

export function useSetBirFormStatusMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.birForms.setStatus.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: ["orpc", "birForms"] }),
		})
	)
}
