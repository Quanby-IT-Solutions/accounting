import { BadRequestException, ServiceUnavailableException } from "@nestjs/common"
import { createHash } from "node:crypto"

import { getPasswordPolicyErrors } from "@repo/contracts/password-policy"

const BREACH_CHECK_TIMEOUT_MS = 3_000
const UNAVAILABLE_MESSAGE = "Password security check is temporarily unavailable. Please try again."

/**
 * Only a five-character SHA-1 prefix is sent to the padded HIBP range API.
 * SHA-1 is used for this lookup only; credential storage keeps Better Auth's hash.
 * https://haveibeenpwned.com/API/v3#SearchingPwnedPasswordsByRange
 */
export async function assertPasswordNotBreached(password: string): Promise<void> {
	// On-premise installations cannot depend on a public breach service. Keep
	// the shared strength/common-password policy enforced without sending data
	// outside the local server. Password history is checked by the caller.
	if (process.env.DEPLOYMENT_MODE === "onpremise") {
		const errors = getPasswordPolicyErrors(password)
		if (errors.length) throw new BadRequestException(errors.join(". "))
		return
	}
	const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase()
	let breached = false
	try {
		const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
			headers: { "Add-Padding": "true", "User-Agent": "QuanbyAccounting-PasswordSecurity" },
			signal: AbortSignal.timeout(BREACH_CHECK_TIMEOUT_MS),
			redirect: "error",
		})
		if (response.status !== 200) throw new Error("Breach check unavailable")
		const body = await response.text()
		if (!body.trim() || body.length > 1_048_576) throw new Error("Invalid breach response")
		for (const line of body.trim().split(/\r?\n/)) {
			const match = /^([A-F0-9]{35}):(\d+)$/i.exec(line.trim())
			if (!match) throw new Error("Invalid breach response")
			// Padding rows have a count of zero and are never matches.
			if (match[1]!.toUpperCase() === hash.slice(5) && /[1-9]/.test(match[2]!)) breached = true
		}
	} catch {
		// Fail closed before credential writes, with no password/hash in logs or errors.
		throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE)
	}
	if (breached)
		throw new BadRequestException(
			"This password has appeared in a data breach. Choose another password."
		)
}
