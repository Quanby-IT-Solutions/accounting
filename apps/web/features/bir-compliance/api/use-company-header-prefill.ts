"use client"

import { useRef, type Dispatch, type SetStateAction } from "react"
import { toast } from "sonner"

import { applyCompanyHeader, type CompanyHeaderSource } from "@repo/contracts/bir-company-header"

import { birFormFilingPeriod } from "../lib/form-draft"
import { usePrefillBirFormMutation } from "./use-bir-compliance"

/** Loads the company Part I header into a new return without replacing later edits. */
export function useCompanyHeaderPrefill(formType: string) {
	const prefillMutation = usePrefillBirFormMutation(true)
	const request = useRef(0)

	async function prefill<TData extends object>(
		initial: TData,
		update: Dispatch<SetStateAction<TData>>
	) {
		const id = ++request.current
		try {
			const { periodStart, periodEnd } = birFormFilingPeriod(initial as Record<string, unknown>)
			const result = await prefillMutation.mutateAsync({
				formType,
				periodStart,
				periodEnd,
			})
			if (id !== request.current) return
			update(current =>
				applyCompanyHeader(initial, current, result.formData as CompanyHeaderSource)
			)
		} catch {
			if (id === request.current)
				toast.error("Company details could not be loaded. Enter the taxpayer details manually.")
		}
	}

	function cancel() {
		request.current += 1
	}

	return { prefill, cancel, isPending: prefillMutation.isPending }
}
