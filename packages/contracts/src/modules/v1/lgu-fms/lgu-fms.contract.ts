import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateLguFmsRecordSchema,
	ListLguFmsRecordsSchema,
	LguFmsRecordIdSchema,
	LguFmsRecordSchema,
	SetLguFmsStatusSchema,
	UpdateLguFmsRecordSchema,
} from "./lgu-fms.schema.js"

export const lguFmsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/lgu-fms",
			summary: "List LGU financial management records",
			tags: ["LGU FMS"],
		})
		.input(ListLguFmsRecordsSchema.optional())
		.output(z.array(LguFmsRecordSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/lgu-fms/{id}",
			summary: "Get LGU financial management record",
			tags: ["LGU FMS"],
		})
		.input(LguFmsRecordIdSchema)
		.output(LguFmsRecordSchema),

	create: oc
		.route({
			method: "POST",
			path: "/lgu-fms",
			summary: "Create LGU financial management record",
			tags: ["LGU FMS"],
		})
		.input(CreateLguFmsRecordSchema)
		.output(LguFmsRecordSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/lgu-fms/{id}",
			summary: "Update LGU financial management record",
			tags: ["LGU FMS"],
		})
		.input(UpdateLguFmsRecordSchema)
		.output(LguFmsRecordSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/lgu-fms/{id}/status",
			summary: "Change LGU financial management record status",
			tags: ["LGU FMS"],
		})
		.input(SetLguFmsStatusSchema)
		.output(LguFmsRecordSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/lgu-fms/{id}",
			summary: "Delete LGU financial management record",
			tags: ["LGU FMS"],
		})
		.input(LguFmsRecordIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type LguFmsContract = typeof lguFmsContract
