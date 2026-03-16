import { z } from "zod"

import {
	CreateItemSchema,
	ItemIdSchema,
	ItemSchema,
	ListItemsSchema,
	UpdateItemSchema,
} from "./items.schema.js"

export const itemsContract = {
	list: {
		method: "GET",
		path: "/items",
		summary: "List all items from the catalog",
		description: "Retrieve all items from the centralized item catalog with optional search filtering",
		tags: ["Items"],
		query: ListItemsSchema,
		responses: {
			200: z.array(ItemSchema),
		},
	},
	get: {
		method: "GET",
		path: "/items/:id",
		summary: "Get a single item by ID",
		description: "Retrieve detailed information about a specific item from the catalog",
		tags: ["Items"],
		pathParams: ItemIdSchema,
		responses: {
			200: ItemSchema,
		},
	},
	create: {
		method: "POST",
		path: "/items",
		summary: "Create a new item in the catalog",
		description: "Add a new item to the centralized item catalog",
		tags: ["Items"],
		body: CreateItemSchema,
		responses: {
			201: ItemSchema,
		},
	},
	update: {
		method: "PATCH",
		path: "/items/:id",
		summary: "Update an existing item",
		description: "Modify the details of an existing item in the catalog",
		tags: ["Items"],
		pathParams: ItemIdSchema,
		body: UpdateItemSchema,
		responses: {
			200: ItemSchema,
		},
	},
	delete: {
		method: "DELETE",
		path: "/items/:id",
		summary: "Delete an item from the catalog",
		description: "Remove an item from the centralized item catalog",
		tags: ["Items"],
		pathParams: ItemIdSchema,
		responses: {
			204: z.void(),
		},
	},
} as const

export type ItemsContract = typeof itemsContract
