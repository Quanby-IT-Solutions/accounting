import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateFinanceFmsRecordSchema,
	ListFinanceFmsRecordsSchema,
	FinanceFmsRecordIdSchema,
	FinanceFmsRecordSchema,
	SetFinanceFmsStatusSchema,
	UpdateFinanceFmsRecordSchema,
} from "./finance-fms.schema.js"

export const financeFmsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/finance-fms",
			summary: "List Financial management records",
			tags: ["Finance FMS"],
		})
		.input(ListFinanceFmsRecordsSchema.optional())
		.output(z.array(FinanceFmsRecordSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/finance-fms/{id}",
			summary: "Get Financial management record",
			tags: ["Finance FMS"],
		})
		.input(FinanceFmsRecordIdSchema)
		.output(FinanceFmsRecordSchema),

	create: oc
		.route({
			method: "POST",
			path: "/finance-fms",
			summary: "Create Financial management record",
			tags: ["Finance FMS"],
		})
		.input(CreateFinanceFmsRecordSchema)
		.output(FinanceFmsRecordSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/finance-fms/{id}",
			summary: "Update Financial management record",
			tags: ["Finance FMS"],
		})
		.input(UpdateFinanceFmsRecordSchema)
		.output(FinanceFmsRecordSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/finance-fms/{id}/status",
			summary: "Change Financial management record status",
			tags: ["Finance FMS"],
		})
		.input(SetFinanceFmsStatusSchema)
		.output(FinanceFmsRecordSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/finance-fms/{id}",
			summary: "Delete Financial management record",
			tags: ["Finance FMS"],
		})
		.input(FinanceFmsRecordIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type FinanceFmsContract = typeof financeFmsContract
