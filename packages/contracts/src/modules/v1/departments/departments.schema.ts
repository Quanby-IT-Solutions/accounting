import { z } from "zod"

export const DepartmentSchema = z.object({
	id: z.string(),
	name: z.string(),
	deptCode: z.string().nullable(),
})

export const DepartmentIdSchema = z.object({
	id: z.string(),
})

export const CreateDepartmentSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	deptCode: z.string().optional(),
})

export const UpdateDepartmentSchema = z.object({
	id: z.string(),
	name: z.string().min(1).optional(),
	deptCode: z.string().nullable().optional(),
})

export const DepartmentListQuerySchema = z.object({
	search: z.string().optional(),
})
