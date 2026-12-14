import { z } from "zod"

import { NewPasswordSchema } from "@repo/contracts/password-policy"

export const RegisterSchema = z
	.object({
		name: z.string().trim().min(1, "Name is required").max(128),
		email: z
			.string()
			.trim()
			.toLowerCase()
			.max(254)
			.pipe(z.email("Please enter a valid email address")),
		password: NewPasswordSchema,
		confirmPassword: z.string().min(1, "Confirm your password."),
	})
	.refine(({ password, confirmPassword }) => password === confirmPassword, {
		path: ["confirmPassword"],
		message: "Passwords must match.",
	})

export type Register = z.infer<typeof RegisterSchema>
