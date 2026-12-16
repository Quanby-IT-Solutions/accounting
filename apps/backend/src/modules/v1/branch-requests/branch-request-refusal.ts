import { BadRequestException, ConflictException } from "@nestjs/common"
import type { z } from "zod"

import {
	BranchRequestInputSchema,
	type BranchRequestInput,
	type BranchRequestItem,
} from "@repo/contracts/branch-requests"

/**
 * RON-366: a refused branch request with the form field it is about, as the
 * setup saves do (SET-1). The message is unchanged; the key reaches the
 * client as `error.details.field`.
 */
export const branchFieldRefusal = (field: BranchRequestItem, message: string) => ({
	message,
	field,
})

/** The detail an issue is about, or undefined for the rest of the request. */
function detailOf(issue: z.core.$ZodIssue | undefined) {
	const [group, field] = issue?.path ?? []
	return group === "details" && typeof field === "string" ? (field as BranchRequestItem) : undefined
}

/** The `request` part of the multipart body, checked against the contract. */
export function parseBranchRequest(body: unknown): BranchRequestInput {
	let request: unknown
	try {
		request = JSON.parse(String((body as { request?: unknown } | undefined)?.request))
	} catch {
		throw new BadRequestException("The branch details are missing.")
	}
	const input = BranchRequestInputSchema.safeParse(request)
	if (input.success) return input.data
	const [issue] = input.error.issues
	const message = issue?.message ?? "Check the branch details and try again."
	const field = detailOf(issue)
	throw new BadRequestException(field ? branchFieldRefusal(field, message) : message)
}

/** The branch code is used, or asked for, already. */
export const branchCodeTaken = (message: string) =>
	new ConflictException(branchFieldRefusal("code", message))
