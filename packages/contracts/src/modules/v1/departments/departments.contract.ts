import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateDepartmentSchema,
	DepartmentIdSchema,
	DepartmentListQuerySchema,
	DepartmentSchema,
	UpdateDepartmentSchema,
} from "./departments.schema.js"

export const departmentsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/departments",
			summary: "List departments",
			description: "Retrieve all departments with optional search",
			tags: ["Departments"],
		})
		.input(DepartmentListQuerySchema)
		.output(z.array(DepartmentSchema)),
	get: oc
		.route({
			method: "GET",
			path: "/departments/{id}",
			summary: "Get department",
			description: "Retrieve a department by ID",
			tags: ["Departments"],
		})
		.input(DepartmentIdSchema)
		.output(DepartmentSchema),
	create: oc
		.route({
			method: "POST",
			path: "/departments",
			summary: "Create department",
			description: "Create a new department",
			tags: ["Departments"],
		})
		.input(CreateDepartmentSchema)
		.output(DepartmentSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/departments/{id}",
			summary: "Update department",
			description: "Update an existing department",
			tags: ["Departments"],
		})
		.input(UpdateDepartmentSchema)
		.output(DepartmentSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/departments/{id}",
			summary: "Delete department",
			description: "Delete department by ID",
			tags: ["Departments"],
		})
		.input(DepartmentIdSchema)
		.output(
			z.object({
				message: z.string(),
				id: z.string(),
			}),
		),
}
