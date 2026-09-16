"use client"

import { toast } from "sonner"

import {
	useBirFormsQuery,
	usePrefillBirFormMutation,
	useSaveBirFormMutation,
} from "./use-bir-compliance"

export function useBirFormWorkspace(formType: string, silent = false) {
	const recordsQuery = useBirFormsQuery({ formType })
	const saveMutation = useSaveBirFormMutation(silent)
	const prefillMutation = usePrefillBirFormMutation(silent)

	async function persistDraft(input: {
		id?: number
		reportRunId?: number
		formNumber: string
		filingYear: number
		formData: Record<string, unknown>
		periodStart?: string
		periodEnd?: string
		templatePath: string
		status?: "draft" | "generated"
	}) {
		try {
			return await saveMutation.mutateAsync({
				formType,
				formVersion: "current",
				status: input.status ?? "draft",
				...input,
			})
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : `Unable to persist BIR ${formType} draft.`
			)
			return null
		}
	}

	return {
		persistedRecords: recordsQuery.data ?? [],
		recordsQuery,
		persistDraft,
		prefillMutation,
		isSaving: saveMutation.isPending,
	}
}
