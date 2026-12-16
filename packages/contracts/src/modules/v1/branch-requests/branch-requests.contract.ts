import { oc } from "@orpc/contract"
import { z } from "zod"

import { BranchDecisionSchema, BranchRequestSchema } from "./branch-requests.schema.js"

const tags = ["Branch requests"]

/** Sending a request carries files, so it is the multipart route `POST /branch-requests`. */
export const branchRequestsContract = {
	list: oc
		.route({ method: "GET", path: "/branch-requests", tags })
		.output(z.array(BranchRequestSchema)),
	cancel: oc
		.route({ method: "POST", path: "/branch-requests/{id}/cancel", tags })
		.input(z.object({ id: z.uuid(), version: z.number().int().nonnegative() }))
		.output(BranchRequestSchema),
	listReview: oc
		.route({ method: "GET", path: "/onboarding/branch-requests", tags })
		.input(
			z.object({
				page: z.coerce.number<number>().int().min(1).max(100_000).default(1),
				search: z.string().trim().max(120).optional(),
			})
		)
		.output(
			z.object({
				items: z.array(BranchRequestSchema),
				total: z.number().int(),
				pending: z.number().int(),
			})
		),
	decide: oc
		.route({ method: "POST", path: "/onboarding/branch-requests/{id}/decision", tags })
		.input(BranchDecisionSchema)
		.output(BranchRequestSchema),
}
