import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import { NewPasswordSchema } from "@repo/contracts/password-policy"

// Public registration never accepts assignments, permissions or security flags.
export const RegisterAccountSchema = z.strictObject({
	name: z.string().trim().min(1, "Name is required").max(128),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.max(254)
		.pipe(z.email("Please enter a valid email address")),
	password: NewPasswordSchema,
})

export class RegisterAccountDto extends createZodDto(RegisterAccountSchema) {}
