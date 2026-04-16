import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateFinanceRecordSchema,
	FinanceRecordIdSchema,
	FinanceRecordSchema,
	ListFinanceRecordsSchema,
	SetFinanceRecordStatusSchema,
	UpdateFinanceRecordSchema,
} from "./finance-core.schema.js"

type FinanceContractConfig = {
	path: `/${string}`
	label: string
	tag: string
}

export function createFinanceModuleContract(config: FinanceContractConfig) {
	return {
		list: oc
			.route({
				method: "GET",
				path: config.path,
				summary: `List ${config.label.toLowerCase()}`,
				tags: [config.tag],
			})
			.input(ListFinanceRecordsSchema.optional())
			.output(z.array(FinanceRecordSchema)),

		get: oc
			.route({
				method: "GET",
				path: `${config.path}/{id}`,
				summary: `Get ${config.label.toLowerCase()} by reference number`,
				tags: [config.tag],
			})
			.input(FinanceRecordIdSchema)
			.output(FinanceRecordSchema),

		create: oc
			.route({
				method: "POST",
				path: config.path,
				summary: `Create ${config.label.toLowerCase()}`,
				tags: [config.tag],
			})
			.input(CreateFinanceRecordSchema)
			.output(FinanceRecordSchema),

		update: oc
			.route({
				method: "PATCH",
				path: `${config.path}/{id}`,
				summary: `Update ${config.label.toLowerCase()}`,
				tags: [config.tag],
			})
			.input(UpdateFinanceRecordSchema)
			.output(FinanceRecordSchema),

		setStatus: oc
			.route({
				method: "POST",
				path: `${config.path}/{id}/status`,
				summary: `Change ${config.label.toLowerCase()} status`,
				tags: [config.tag],
			})
			.input(SetFinanceRecordStatusSchema)
			.output(FinanceRecordSchema),

		delete: oc
			.route({
				method: "DELETE",
				path: `${config.path}/{id}`,
				summary: `Delete ${config.label.toLowerCase()}`,
				tags: [config.tag],
			})
			.input(FinanceRecordIdSchema)
			.output(z.object({ ok: z.boolean(), id: z.string() })),
	}
}
