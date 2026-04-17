import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import { APP_ROLES, defaultAppRole } from "@repo/contracts"

const createUserSchema = z.object({
	email: z
		.string()
		.email()
		.regex(/^[a-zA-Z0-9._%+-]+@gmail\.com$/i, "Only Gmail addresses are allowed"),
	password: z.string().min(8, "Password must be at least 8 characters"),
	name: z.string().min(1, "Name is required"),
	image: z.string().optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	userType: z.enum(["SuperAdmin", "Admin", "User", "Head"]).optional(),
	officeId: z.string().nullable().optional(),
	role: z.enum(APP_ROLES).default(defaultAppRole()),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
})

export class CreateUserDto extends createZodDto(createUserSchema) {}
