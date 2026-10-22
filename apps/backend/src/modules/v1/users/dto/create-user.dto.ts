import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import { APP_ROLES, APP_ROUTE_PATHS, DASHBOARD_ROUTE, defaultAppRole } from "@repo/contracts"

const createUserSchema = z.object({
	companyId: z.string().uuid().optional(),
	isAdmin: z.boolean().default(false),
	email: z.string().email(),
	password: z.string().min(8, "Password must be at least 8 characters"),
	name: z.string().min(1, "Name is required"),
	image: z.string().optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	userType: z.enum(["SuperAdmin"]).optional(),
	officeId: z.string().nullable().optional(),
	role: z.enum(APP_ROLES).default(defaultAppRole()),
	allowedRoutes: z.array(z.enum(APP_ROUTE_PATHS)).default([DASHBOARD_ROUTE]),
	restrictedRedirectPath: z.enum(APP_ROUTE_PATHS).default(DASHBOARD_ROUTE),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
})

export class CreateUserDto extends createZodDto(createUserSchema) {}
