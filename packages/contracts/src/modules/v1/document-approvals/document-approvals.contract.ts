import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	DocumentApprovalActionSchema,
	DocumentApprovalInboxItemSchema,
	DocumentApprovalInboxSchema,
	DocumentApprovalSummarySchema,
	SubmitDocumentApprovalSchema,
} from "./document-approvals.schema.js"

export const documentApprovalsContract = {
	submit: oc
		.route({
			method: "POST",
			path: "/document-approvals/submit",
			summary: "Submit document to approval workflow",
			tags: ["Document Approvals"],
		})
		.input(SubmitDocumentApprovalSchema)
		.output(DocumentApprovalSummarySchema),

	inbox: oc
		.route({
			method: "GET",
			path: "/document-approvals/inbox",
			summary: "List document approvals pending for a role",
			tags: ["Document Approvals"],
		})
		.input(DocumentApprovalInboxSchema)
		.output(z.array(DocumentApprovalInboxItemSchema)),

	act: oc
		.route({
			method: "POST",
			path: "/document-approvals/act",
			summary: "Approve / return / reject document at current sequence",
			tags: ["Document Approvals"],
		})
		.input(DocumentApprovalActionSchema)
		.output(DocumentApprovalSummarySchema),
} as const

export type DocumentApprovalsContract = typeof documentApprovalsContract
