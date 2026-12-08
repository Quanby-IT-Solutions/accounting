import { z } from "zod"

/**
 * Shared check for `BETTER_AUTH_SECRET` (AUTH-1, flow F5 in docs/DOMAIN-MODEL.md).
 *
 * Ported from the template's `packages/auth/src/secret-schema.ts` (commit
 * `5d69f755`). The template fails closed. Accounting **warns by default** and
 * fails only when `AUTH_SECRET_ENFORCE=true` (PRD D11), because
 * `apps/backend/.env.example` ships a placeholder that running sites and dev
 * machines may still use.
 *
 * The backend runs {@link enforceAuthSecretPolicy} in `bootstrap()` before
 * anything listens; it is the only process that holds the secret (the web app
 * imports only types from `@repo/auth`). `config.ts` declares
 * `AUTH_SECRET_ENFORCE` in its env schema but doesn't import this file, because
 * existing tests load `config.ts` with a fixed import list. Both env schemas
 * keep `BETTER_AUTH_SECRET` as `z.string()`, so a missing secret behaves exactly
 * as before.
 */

/** `openssl rand -base64 32` produces 44 characters; 32 is the floor. */
export const AUTH_SECRET_MIN_LENGTH = 32

/** Lowercased prefixes of values copied from examples instead of generated. */
export const PLACEHOLDER_SECRET_PREFIXES = [
	"default-secret",
	"replace-me",
	"replace_me",
	"change-me",
	"changeme",
	"your-secret",
	"your_secret",
	"<",
] as const

export type AuthSecretStatus = "ok" | "short" | "placeholder" | "missing"

/** True when `value` looks like an unedited placeholder. */
export function isPlaceholderSecret(value: string): boolean {
	const normalized = value.trim().toLowerCase()
	return PLACEHOLDER_SECRET_PREFIXES.some(prefix => normalized.startsWith(prefix))
}

export function classifyAuthSecret(value: string | undefined): AuthSecretStatus {
	if (!value?.trim()) return "missing"
	if (isPlaceholderSecret(value)) return "placeholder"
	if (value.length < AUTH_SECRET_MIN_LENGTH) return "short"
	return "ok"
}

const FIX =
	"Generate one with `openssl rand -base64 32` and set BETTER_AUTH_SECRET. Rotating it signs everyone out; see docs/authentication.md."

const PROBLEM: Record<Exclude<AuthSecretStatus, "ok">, string> = {
	missing: "BETTER_AUTH_SECRET is not set.",
	placeholder: "BETTER_AUTH_SECRET is a placeholder value, so sessions can be forged.",
	short: `BETTER_AUTH_SECRET is shorter than ${AUTH_SECRET_MIN_LENGTH} characters.`,
}

export type AuthSecretCheck =
	| { status: "ok"; level: "none" }
	| { status: Exclude<AuthSecretStatus, "ok">; level: "warn" | "fatal"; message: string }

/**
 * Decide what to do. The message names the problem and the fix, never the value.
 * In enforce mode, missing or placeholder is fatal and short only warns.
 */
export function checkAuthSecret(secret: string | undefined, enforce: boolean): AuthSecretCheck {
	const status = classifyAuthSecret(secret)
	if (status === "ok") return { status, level: "none" }
	const fatal = enforce && (status === "missing" || status === "placeholder")
	const mode = enforce ? "" : " Set AUTH_SECRET_ENFORCE=true to refuse startup instead of warning."
	return {
		status,
		level: fatal ? "fatal" : "warn",
		message: `${PROBLEM[status]} ${FIX}${fatal ? "" : mode}`,
	}
}

/** `AUTH_SECRET_ENFORCE` is on only when exactly `true`. Default (unset) = today: warn only. */
export function isAuthSecretEnforced(
	env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
	return env.AUTH_SECRET_ENFORCE?.trim().toLowerCase() === "true"
}

type PolicyLogger = { warn: (message: string) => void; error: (message: string) => void }

const REPORTED = Symbol.for("quanby.auth-secret-policy.reported")

/**
 * Logs at most one warning per process. When the check is fatal it logs the
 * message and exits 1, which callers do before the server listens.
 */
export function enforceAuthSecretPolicy(
	env: Readonly<Record<string, string | undefined>> = process.env,
	logger: PolicyLogger = { warn: m => console.warn(m), error: m => console.error(m) },
	exit: (code: number) => never = code => process.exit(code)
): AuthSecretCheck {
	const result = checkAuthSecret(env.BETTER_AUTH_SECRET, isAuthSecretEnforced(env))
	if (result.level === "fatal") {
		logger.error(`[auth] ${result.message}`)
		exit(1)
	}
	const registry = globalThis as Record<symbol, unknown>
	if (result.level === "warn" && !registry[REPORTED]) {
		registry[REPORTED] = true
		logger.warn(`[auth] ${result.message}`)
	}
	return result
}

/**
 * The template's strict schema, for code that wants fail-closed validation
 * explicitly. Not wired into either env schema (default = today).
 */
export const authSecretSchema = z
	.string()
	.min(
		AUTH_SECRET_MIN_LENGTH,
		`BETTER_AUTH_SECRET must be at least ${AUTH_SECRET_MIN_LENGTH} characters. ${FIX}`
	)
	.refine(value => !isPlaceholderSecret(value), {
		message: `BETTER_AUTH_SECRET is a placeholder. ${FIX}`,
	})
