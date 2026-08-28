"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type EJournalPreview = V1Outputs["eJournal"]["preview"]
export type EJournalManifest = V1Outputs["eJournal"]["listManifests"][number]
export type EJournalInput = V1Inputs["eJournal"]["export"]

export function useEJournalPreviewMutation() {
	return useMutation(orpc.eJournal.preview.mutationOptions())
}

export function useEJournalExportMutation() {
	const client = useQueryClient()
	return useMutation(
		orpc.eJournal.export.mutationOptions({
			onSuccess: () => client.invalidateQueries({ queryKey: orpc.eJournal.key() }),
		})
	)
}

export function useEJournalManifestsQuery(enabled = true) {
	return useQuery(
		orpc.eJournal.listManifests.queryOptions({ input: {}, enabled, staleTime: 30_000 })
	)
}
