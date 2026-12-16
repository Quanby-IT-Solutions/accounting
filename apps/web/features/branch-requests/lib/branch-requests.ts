import {
	BRANCH_DETAIL_LABELS,
	BRANCH_DOCUMENT_LABELS,
	BranchRequestSchema,
	type BranchDocumentKind,
	type BranchRequest,
	type BranchRequestDetails,
	type BranchRequestInput,
	type BranchRequestItem,
} from "@repo/contracts"

import { getApiErrorMessage } from "@/core/lib/api-error"

export const branchItemLabels: Record<BranchRequestItem, string> = {
	...BRANCH_DETAIL_LABELS,
	...BRANCH_DOCUMENT_LABELS,
}

export const branchDetailKeys = Object.keys(BRANCH_DETAIL_LABELS) as (keyof BranchRequestDetails)[]

export function branchRequestStatus(request: BranchRequest) {
	if (request.status === "changes_requested") return "Corrections requested"
	if (request.status === "approved") return "Approved"
	if (request.status === "cancelled") return "Cancelled"
	return request.updated ? "Resubmitted, for review" : "For review"
}

/** The details and every chosen file go in one request, so nothing is half sent. */
export async function submitBranchRequest(
	input: BranchRequestInput,
	files: Partial<Record<BranchDocumentKind, File>>
) {
	const body = new FormData()
	body.append("request", JSON.stringify(input))
	for (const [kind, file] of Object.entries(files)) if (file) body.append(kind, file)
	const response = await fetch("/api/v1/branch-requests", { method: "POST", body })
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(getApiErrorMessage(payload, "The request could not be sent. Please try again."))
	return BranchRequestSchema.parse(payload)
}
