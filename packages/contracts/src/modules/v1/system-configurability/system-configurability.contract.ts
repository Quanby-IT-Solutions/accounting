import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateReferenceTableEntrySchema,
	CreateSystemConfigEntrySchema,
	ListReferenceTableEntriesSchema,
	ListSystemConfigEntriesSchema,
	ReferenceTableEntryIdSchema,
	ReferenceTableEntrySchema,
	SystemConfigEntryIdSchema,
	SystemConfigEntrySchema,
	UpdateReferenceTableEntrySchema,
	UpdateSystemConfigEntrySchema,
} from "./system-configurability.schema.js"

const SYSTEM_CONFIG_TAG = "System Configurability"

export const systemConfigEntriesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/system-config/entries",
			summary: "List system configuration entries",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(ListSystemConfigEntriesSchema.optional())
		.output(z.array(SystemConfigEntrySchema)),
	create: oc
		.route({
			method: "POST",
			path: "/system-config/entries",
			summary: "Create system configuration entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(CreateSystemConfigEntrySchema)
		.output(SystemConfigEntrySchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/system-config/entries/{id}",
			summary: "Update system configuration entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(UpdateSystemConfigEntrySchema)
		.output(SystemConfigEntrySchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/system-config/entries/{id}",
			summary: "Delete system configuration entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(SystemConfigEntryIdSchema)
		.output(
			z.object({
				message: z.string(),
				id: z.number(),
			})
		),
} as const

export const referenceTableEntriesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/system-config/reference-tables",
			summary: "List reference table entries",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(ListReferenceTableEntriesSchema.optional())
		.output(z.array(ReferenceTableEntrySchema)),
	create: oc
		.route({
			method: "POST",
			path: "/system-config/reference-tables",
			summary: "Create reference table entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(CreateReferenceTableEntrySchema)
		.output(ReferenceTableEntrySchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/system-config/reference-tables/{id}",
			summary: "Update reference table entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(UpdateReferenceTableEntrySchema)
		.output(ReferenceTableEntrySchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/system-config/reference-tables/{id}/deactivate",
			summary: "Deactivate reference table entry",
			tags: [SYSTEM_CONFIG_TAG],
		})
		.input(ReferenceTableEntryIdSchema)
		.output(ReferenceTableEntrySchema),
} as const
