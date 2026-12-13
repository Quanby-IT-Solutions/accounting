import { createZodDto } from "nestjs-zod"
import { z } from "zod"

import { MAX_PASSWORD_LENGTH, NewPasswordSchema } from "@repo/contracts/password-policy"

const ApplicantEmailSchema = z
	.string()
	.trim()
	.toLowerCase()
	.max(254)
	.pipe(z.email("Please enter a valid email address"))

// Public registration never accepts assignments, permissions or security flags.
export const RegisterAccountSchema = z.strictObject({
	name: z.string().trim().min(1, "Name is required").max(128),
	email: ApplicantEmailSchema,
	password: NewPasswordSchema,
})

export class RegisterAccountDto extends createZodDto(RegisterAccountSchema) {}

export class VerifyApplicantEmailDto extends createZodDto(
	z.strictObject({
		email: ApplicantEmailSchema,
		code: z
			.string()
			.trim()
			.regex(/^\d{6}$/u, "Enter the six-digit verification code"),
		password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
	})
) {}

export class ResendApplicantEmailDto extends createZodDto(
	z.strictObject({ email: ApplicantEmailSchema })
) {}
