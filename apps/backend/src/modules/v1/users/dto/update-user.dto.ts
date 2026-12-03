import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import { APP_ROLES, APP_ROUTE_PATHS } from "@repo/contracts"

const updateUserSchema = z.object({
	clientWorkspaceIds: z
		.array(z.string().trim().min(1).max(200))
		.max(200)
		.refine(ids => new Set(ids).size === ids.length, "Select each client only once.")
		.optional(),
	companyId: z.string().uuid().optional(),
	isAdmin: z.boolean().optional(),
	email: z.string().trim().toLowerCase().email().optional(),
	name: z.string().trim().min(1).optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	branchId: z.number().int().positive().nullable().optional(),
	officeId: z.string().nullable().optional(),
	role: z.enum(APP_ROLES).optional(),
	allowedRoutes: z.array(z.enum(APP_ROUTE_PATHS)).optional(),
	restrictedRedirectPath: z.enum(APP_ROUTE_PATHS).optional(),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
	image: z.string().nullable().optional(),
	isSuspended: z.boolean().optional(),
	failedLoginCount: z.number().int().nonnegative().optional(),
	lockedAt: z.coerce.date().nullable().optional(),
	lastLoginAt: z.coerce.date().nullable().optional(),
	dormantFlaggedAt: z.coerce.date().nullable().optional(),
	passwordExpiresAt: z.coerce.date().nullable().optional(),
	mustChangePassword: z.boolean().optional(),
})

export class UpdateUserDto extends createZodDto(updateUserSchema) {}
