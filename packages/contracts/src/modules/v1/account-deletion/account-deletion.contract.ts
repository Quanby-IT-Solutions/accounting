import { oc } from "@orpc/contract"

import {
	AccountDeletionRequestSchema,
	AccountDeletionResultSchema,
} from "./account-deletion.schema.js"

/**
 * Account deletion API contract (ACC-5B)
 */
export const accountDeletionContract = {
	/**
	 * Close the signed-in user's own login. Nothing is erased: BIR rules
	 * require the issuer's invoice records to be kept.
	 * POST /account-deletion-requests
	 */
	request: oc
		.route({
			method: "POST",
			path: "/account-deletion-requests",
			summary: "Request account deletion",
			description:
				"Suspends the signed-in user's login and ends every session after checking their email and current password. Invoice records are kept.",
			tags: ["Account"],
		})
		.input(AccountDeletionRequestSchema)
		.output(AccountDeletionResultSchema),
}
