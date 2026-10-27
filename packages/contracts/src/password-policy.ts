import { z } from "zod"

export const MIN_PASSWORD_LENGTH = 12
export const MAX_PASSWORD_LENGTH = 128
export const PASSWORD_REQUIREMENTS =
	"Use 12–128 characters with an uppercase letter, a lowercase letter, a number and a special character. Avoid common passwords."

// Block familiar password stems even when padded with digits or punctuation.
// The server additionally checks the complete password against breached hashes.
const COMMON_PASSWORD_STEMS = new Set([
	"admin",
	"administrator",
	"changeme",
	"dragon",
	"football",
	"iloveyou",
	"letmein",
	"login",
	"master",
	"monkey",
	"passw0rd",
	"password",
	"passwordpassword",
	"princess",
	"qwerty",
	"qwertyuiop",
	"secret",
	"sunshine",
	"trustnoone",
	"welcome",
	"welcomehome",
])

export function isCommonPassword(password: string): boolean {
	const normalized = password
		.toLowerCase()
		.replaceAll("@", "a")
		.replaceAll("$", "s")
		.replace(/[^a-z0-9]/g, "")
		.replace(/^\d+|\d+$/g, "")
	return COMMON_PASSWORD_STEMS.has(normalized)
}

export function getPasswordChecks(password: string) {
	return {
		minLength: password.length >= MIN_PASSWORD_LENGTH,
		maxLength: password.length <= MAX_PASSWORD_LENGTH,
		hasUpperCase: /[A-Z]/.test(password),
		hasLowerCase: /[a-z]/.test(password),
		hasNumber: /[0-9]/.test(password),
		hasSpecial: /[^\p{L}\p{N}\s]/u.test(password),
		notCommon: !isCommonPassword(password),
	}
}

export function getPasswordPolicyErrors(password: string): string[] {
	const checks = getPasswordChecks(password)
	const errors: string[] = []
	if (!checks.minLength)
		errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
	if (!checks.maxLength)
		errors.push(`Password must be at most ${MAX_PASSWORD_LENGTH} characters long`)
	if (!checks.hasUpperCase) errors.push("Password must contain an uppercase letter")
	if (!checks.hasLowerCase) errors.push("Password must contain a lowercase letter")
	if (!checks.hasNumber) errors.push("Password must contain a number")
	if (!checks.hasSpecial) errors.push("Password must contain a special character")
	if (!checks.notCommon) errors.push("Choose a password that is not common or easily guessed")
	return errors
}

export function isPasswordValid(password: string): boolean {
	return getPasswordPolicyErrors(password).length === 0
}

// Used only for new passwords. Current passwords and login remain unrestricted
// so existing credentials continue to work until their owner changes them.
export const NewPasswordSchema = z.string().superRefine((password, context) => {
	for (const message of getPasswordPolicyErrors(password))
		context.addIssue({ code: "custom", message })
})
