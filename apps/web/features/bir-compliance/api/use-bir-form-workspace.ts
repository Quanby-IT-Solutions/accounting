"use client"

import { useRef } from "react"
import { toast } from "sonner"

import {
	useBirFormsQuery,
	usePrefillBirFormMutation,
	useSaveBirFormMutation,
} from "./use-bir-compliance"

export function useBirFormWorkspace(formType: string, silent = false) {
	const recordsQuery = useBirFormsQuery({ formType })
	// This hook handles save errors; suppress the global mutation toast to avoid
	// reporting both an automatic success and a failed save to the user.
	const saveMutation = useSaveBirFormMutation(true)
	const prefillMutation = usePrefillBirFormMutation(silent)
	const saveInFlight = useRef(false)

	async function persistDraft(input: {
		id?: number
		branchId?: number
		reportRunId?: number
		formNumber: string
		filingYear: number
		formData: Record<string, unknown>
		periodStart?: string
		periodEnd?: string
		templatePath: string
		status?: "draft" | "generated" | "submitted"
	}) {
		if (saveInFlight.current) return null
		saveInFlight.current = true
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
		} finally {
			saveInFlight.current = false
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
