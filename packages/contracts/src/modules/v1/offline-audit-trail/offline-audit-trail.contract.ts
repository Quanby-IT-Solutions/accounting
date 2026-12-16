import { oc } from "@orpc/contract"

import {
	OfflineAuditTrailInputSchema,
	OfflineAuditTrailPageSchema,
} from "./offline-audit-trail.schema.js"

/** RON-357: read-only. There is no write, void, retire or release route here. */
export const offlineAuditTrailContract = {
	list: oc
		.route({
			method: "GET",
			path: "/offline-audit-trail",
			summary: "List the offline and numbering audit trail (company administrators only)",
			tags: ["Offline audit trail"],
		})
		.input(OfflineAuditTrailInputSchema)
		.output(OfflineAuditTrailPageSchema),
} as const
