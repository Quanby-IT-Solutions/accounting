import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreatePropertyCardSchema,
	PropertyCardIdSchema,
	PropertyCardSchema,
	UpdatePropertyCardSchema,
} from "./property-cards.schema.js"

export const propertyCardsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/property-cards",
			summary: "List all property cards",
			description: "Retrieve all property card items",
			tags: ["Property Cards"],
		})
		.output(z.array(PropertyCardSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/property-cards/{id}",
			summary: "Get property card by ID",
			description: "Retrieve a single property card by its ID",
			tags: ["Property Cards"],
		})
		.input(PropertyCardIdSchema)
		.output(PropertyCardSchema),

	create: oc
		.route({
			method: "POST",
			path: "/property-cards",
			summary: "Create property card",
			description: "Create a new property card item",
			tags: ["Property Cards"],
		})
		.input(CreatePropertyCardSchema)
		.output(PropertyCardSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/property-cards/{id}",
			summary: "Update property card",
			description: "Update an existing property card item",
			tags: ["Property Cards"],
		})
		.input(UpdatePropertyCardSchema)
		.output(PropertyCardSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/property-cards/{id}",
			summary: "Delete property card",
			description: "Delete a property card item by its ID",
			tags: ["Property Cards"],
		})
		.input(PropertyCardIdSchema)
		.output(z.object({ ok: z.boolean(), propertyCardNo: z.string() })),
}

export type PropertyCardsContract = typeof propertyCardsContract
