import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateSupplierSchema,
	ListSuppliersSchema,
	SupplierIdSchema,
	SupplierSchema,
	UpdateSupplierSchema,
} from "./suppliers.schema.js"

export const suppliersContract = {
	list: oc
		.route({
			method: "GET",
			path: "/suppliers",
			summary: "List all suppliers",
			description: "Retrieve all suppliers from the directory with optional search and filter",
			tags: ["Suppliers"],
		})
		.input(ListSuppliersSchema)
		.output(z.array(SupplierSchema)),
	get: oc
		.route({
			method: "GET",
			path: "/suppliers/{id}",
			summary: "Get a supplier by ID",
			description: "Retrieve a single supplier record",
			tags: ["Suppliers"],
		})
		.input(SupplierIdSchema)
		.output(SupplierSchema),
	create: oc
		.route({
			method: "POST",
			path: "/suppliers",
			summary: "Create a supplier",
			description: "Add a new supplier to the directory",
			tags: ["Suppliers"],
		})
		.input(CreateSupplierSchema)
		.output(SupplierSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/suppliers/{id}",
			summary: "Update a supplier",
			description: "Update an existing supplier record",
			tags: ["Suppliers"],
		})
		.input(UpdateSupplierSchema)
		.output(SupplierSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/suppliers/{id}",
			summary: "Delete a supplier",
			description: "Remove a supplier from the directory",
			tags: ["Suppliers"],
		})
		.input(SupplierIdSchema)
		.output(z.void()),
} as const

export type SuppliersContract = typeof suppliersContract
