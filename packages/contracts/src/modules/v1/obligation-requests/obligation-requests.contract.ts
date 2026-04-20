import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateObligationRequestSchema,
	ListObligationRequestsSchema,
	ObligationRequestIdSchema,
	ObligationRequestSchema,
	SetObligationRequestStatusSchema,
	UpdateObligationRequestSchema,
} from "./obligation-requests.schema.js"

export const obligationRequestsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/obligation-requests",
			summary: "List obligation requests",
			tags: ["Obligation Requests"],
		})
		.input(ListObligationRequestsSchema.optional())
		.output(z.array(ObligationRequestSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/obligation-requests/{id}",
			summary: "Get obligation request by OBR No.",
			tags: ["Obligation Requests"],
		})
		.input(ObligationRequestIdSchema)
		.output(ObligationRequestSchema),

	create: oc
		.route({
			method: "POST",
			path: "/obligation-requests",
			summary: "Create obligation request",
			tags: ["Obligation Requests"],
		})
		.input(CreateObligationRequestSchema)
		.output(ObligationRequestSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/obligation-requests/{id}",
			summary: "Update obligation request",
			tags: ["Obligation Requests"],
		})
		.input(UpdateObligationRequestSchema)
		.output(ObligationRequestSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/obligation-requests/{id}/status",
			summary: "Change obligation request status",
			tags: ["Obligation Requests"],
		})
		.input(SetObligationRequestStatusSchema)
		.output(ObligationRequestSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/obligation-requests/{id}",
			summary: "Delete obligation request",
			tags: ["Obligation Requests"],
		})
		.input(ObligationRequestIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type ObligationRequestsContract = typeof obligationRequestsContract
