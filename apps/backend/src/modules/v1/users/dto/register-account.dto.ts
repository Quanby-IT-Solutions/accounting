import { createZodDto } from "nestjs-zod"
import { z } from "zod"

// Public registration never accepts assignments, permissions or security flags.
export const RegisterAccountSchema = z.strictObject({
	name: z.string().trim().min(1, "Name is required").max(128),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.max(254)
		.pipe(z.email("Please enter a valid email address")),
	password: z.string().min(8, "Password must be at least 8 characters").max(128),
})

export class RegisterAccountDto extends createZodDto(RegisterAccountSchema) {}
