import { z } from "zod"

import { NewPasswordSchema } from "@repo/contracts/password-policy"

export const RegisterSchema = z.object({
	name: z.string().trim().min(1, "Name is required").max(128),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.max(254)
		.pipe(z.email("Please enter a valid email address")),
	password: NewPasswordSchema,
})

export type Register = z.infer<typeof RegisterSchema>
