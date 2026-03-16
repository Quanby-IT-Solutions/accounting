import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateItemSchema,
	ItemIdSchema,
	ItemSchema,
	ListItemsSchema,
	UpdateItemSchema,
} from "./items.schema.js"

export const itemsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/items",
			summary: "List all items from the catalog",
			description: "Retrieve all items from the centralized item catalog with optional search filtering",
			tags: ["Items"],
		})
		.input(ListItemsSchema)
		.output(z.array(ItemSchema)),
	get: oc
		.route({
			method: "GET",
			path: "/items/{id}",
			summary: "Get a single item by ID",
			description: "Retrieve detailed information about a specific item from the catalog",
			tags: ["Items"],
		})
		.input(ItemIdSchema)
		.output(ItemSchema),
	create: oc
		.route({
			method: "POST",
			path: "/items",
			summary: "Create a new item in the catalog",
			description: "Add a new item to the centralized item catalog",
			tags: ["Items"],
		})
		.input(CreateItemSchema)
		.output(ItemSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/items/{id}",
			summary: "Update an existing item",
			description: "Modify the details of an existing item in the catalog",
			tags: ["Items"],
		})
		.input(UpdateItemSchema)
		.output(ItemSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/items/{id}",
			summary: "Delete an item from the catalog",
			description: "Remove an item from the centralized item catalog",
			tags: ["Items"],
		})
		.input(ItemIdSchema)
		.output(z.void()),
} as const

export type ItemsContract = typeof itemsContract
