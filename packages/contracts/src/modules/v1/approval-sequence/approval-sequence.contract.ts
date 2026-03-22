import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ActivateApprovalSequenceSchema,
	ApprovalSequenceSchema,
	ListApprovalSequenceSchema,
	UpsertApprovalSequenceSchema,
} from "./approval-sequence.schema.js"

export const approvalSequenceContract = {
	list: oc
		.route({
			method: "GET",
			path: "/approval-sequence",
			summary: "List approval sequences",
			tags: ["Approval Sequence"],
		})
		.input(ListApprovalSequenceSchema)
		.output(z.array(ApprovalSequenceSchema)),

	upsert: oc
		.route({
			method: "PUT",
			path: "/approval-sequence",
			summary: "Create or update active approval sequence for a document type",
			tags: ["Approval Sequence"],
		})
		.input(UpsertApprovalSequenceSchema)
		.output(ApprovalSequenceSchema),

	activate: oc
		.route({
			method: "PATCH",
			path: "/approval-sequence/activate",
			summary: "Activate a specific workflow for a document type",
			tags: ["Approval Sequence"],
		})
		.input(ActivateApprovalSequenceSchema)
		.output(ApprovalSequenceSchema),
} as const

export type ApprovalSequenceContract = typeof approvalSequenceContract
