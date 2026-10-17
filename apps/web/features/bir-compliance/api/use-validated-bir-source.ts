"use client"

import { toast } from "sonner"

import { birSourceIssue } from "../lib/source-validation"
import { useBirReportQuery } from "./use-bir-compliance"

export function useValidatedBirSource(reportId: number | null, formType: string) {
	const query = useBirReportQuery(reportId)
	const reason = !reportId
		? null
		: query.isPending
			? "Verifying the linked source calculation…"
			: query.isError || !query.data
				? "The linked source could not be verified. Retry before exporting this return."
				: birSourceIssue(query.data, reportId, formType)

	async function verify() {
		if (!reportId) return true
		const result = await query.refetch()
		const issue =
			result.error || !result.data
				? "The linked source could not be verified. Retry before exporting this return."
				: birSourceIssue(result.data, reportId, formType)
		if (issue) toast.error(issue, { position: "top-center" })
		return !issue
	}

	return { ready: !reason, reason, verify }
}
