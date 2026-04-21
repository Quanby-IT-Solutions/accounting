import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ListSecurityEventsSchema,
	ListSecurityReportsSchema,
	SecurityEventSchema,
	SecurityReportRowSchema,
} from "./security-events.schema.js"

export const securityEventsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/security-events",
			summary: "List security events",
			description: "Retrieve security event logs with optional filters.",
			tags: ["Security"],
		})
		.input(ListSecurityEventsSchema)
		.output(z.array(SecurityEventSchema)),

	securityReports: oc
		.route({
			method: "GET",
			path: "/security-events/reports",
			summary: "List security administrator reports",
			description: "Retrieve one of the 12 required security administrator report datasets.",
			tags: ["Security"],
		})
		.input(ListSecurityReportsSchema)
		.output(z.array(SecurityReportRowSchema)),
} as const

export type SecurityEventsContract = typeof securityEventsContract
