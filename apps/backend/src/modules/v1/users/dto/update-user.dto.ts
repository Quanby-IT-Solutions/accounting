import { createZodDto } from "nestjs-zod"
import { z } from "zod"

const updateUserSchema = z.object({
	email: z.string().email().optional(),
	name: z.string().min(1).optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	userType: z.enum(["SuperAdmin", "Admin", "User", "Head"]).optional(),
	officeId: z.string().nullable().optional(),
	role: z.enum(["enduser", "supply", "inspection", "accounting", "superadmin"]).optional(),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
	image: z.string().nullable().optional(),
	isSuspended: z.boolean().optional(),
})

export class UpdateUserDto extends createZodDto(updateUserSchema) {}
