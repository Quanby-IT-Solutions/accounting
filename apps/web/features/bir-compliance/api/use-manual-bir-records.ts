"use client"

import { toast } from "sonner"

import { birFormFilingPeriod, hasInvalidDraftFields } from "../lib/form-draft"
import { useBirFormWorkspace } from "./use-bir-form-workspace"

const STATUS_LABELS: Record<string, string> = {
	draft: "Draft",
	generated: "Generated",
	reviewed: "Reviewed",
	finalized: "Finalized",
	submitted: "Filed",
	voided: "Voided",
}

/** Manual returns use the same persisted records and status locks as generated returns. */
export function useManualBirRecords<TData extends object>(
	formType: string,
	createBlank: () => TData
) {
	const workspace = useBirFormWorkspace(formType, true)
	const records = workspace.persistedRecords.map(record => ({
		id: String(record.id),
		formNo: record.formNumber,
		data: { ...createBlank(), ...record.formData } as TData,
		status: STATUS_LABELS[record.status] ?? record.status,
	}))

	function canEdit(id: string | null) {
		return (
			!id ||
			workspace.persistedRecords.some(
				record => String(record.id) === id && ["draft", "generated"].includes(record.status)
			)
		)
	}

	async function save(input: {
		id: string | null
		data: TData
		errors: Partial<Record<keyof TData, string>>
		templatePath: string
	}) {
		if (workspace.isSaving) return null
		if (hasInvalidDraftFields(input.data, input.errors)) {
			toast.error(`Correct the highlighted ${formType} fields before saving.`, {
				position: "top-center",
			})
			return null
		}
		const existing = workspace.persistedRecords.find(record => String(record.id) === input.id)
		if (input.id && !existing) {
			toast.error("The saved form could not be found. Reload the records before editing.")
			return null
		}
		if (!canEdit(input.id)) {
			toast.error("Reviewed, finalized, filed, and voided forms are read-only.")
			return null
		}
		try {
			const period = birFormFilingPeriod(input.data as Record<string, unknown>)
			const saved = await workspace.persistDraft({
				id: existing?.id,
				branchId: existing?.branchId ?? undefined,
				reportRunId: existing?.reportRunId ?? undefined,
				formNumber:
					existing?.formNumber ??
					`BIR-${formType}-${period.filingYear}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
				...period,
				formData: structuredClone(input.data) as Record<string, unknown>,
				templatePath: input.templatePath,
				status: existing?.status === "generated" ? "generated" : "draft",
			})
			if (saved) toast.success(`BIR Form ${formType} draft ${existing ? "updated" : "saved"}.`)
			return saved
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The return period is invalid.")
			return null
		}
	}

	return {
		records,
		canEdit,
		save,
		isSaving: workspace.isSaving,
		recordsQuery: workspace.recordsQuery,
	}
}
