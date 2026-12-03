import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROLES,
	APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
} from "@repo/contracts"
import { NewPasswordSchema } from "@repo/contracts/password-policy"

const createUserSchema = z.object({
	clientWorkspaceIds: z
		.array(z.string().trim().min(1).max(200))
		.max(200)
		.refine(ids => new Set(ids).size === ids.length, "Select each client only once.")
		.optional(),
	companyId: z.string().uuid().optional(),
	isAdmin: z.boolean().default(false),
	email: z.string().trim().toLowerCase().email(),
	password: NewPasswordSchema,
	name: z.string().trim().min(1, "Name is required"),
	isSuspended: z.boolean().default(false),
	image: z.string().optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	branchId: z.number().int().positive().nullable().optional(),
	officeId: z.string().nullable().optional(),
	role: z.enum(APP_ROLES).default("accountant"),
	allowedRoutes: z.array(z.enum(APP_ROUTE_PATHS)).default(ACCOUNTANT_APP_ROUTE_PATHS),
	restrictedRedirectPath: z.enum(APP_ROUTE_PATHS).default(DASHBOARD_ROUTE),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
})

export class CreateUserDto extends createZodDto(createUserSchema) {}
