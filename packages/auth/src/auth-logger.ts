import { AsyncLocalStorage } from "node:async_hooks"
import type { BetterAuthOptions } from "better-auth"

import { redact, redactSqlParams } from "@repo/observability"

import { withSafeDatabaseErrors } from "./safe-database-errors.js"

type AuthLogger = NonNullable<BetterAuthOptions["logger"]>

/** `redactSqlParams`, plus a `params:` list that appears mid-line in a wrapped message. */
function redactParams(text: string): string {
	return redactSqlParams(text).replace(/params: (?!\[redacted\]).*$/gm, "params: [redacted]")
}

/**
 * Better Auth logging in structured mode (AUTH-4). Adapted from the
 * template's `packages/auth/src/auth-logger.ts` (PR #66).
 *
 * Only installed when `LOG_FORMAT=json`. Each Better Auth log call becomes one
 * JSON line with the request ID, the error name and code, and messages with
 * SQL parameter values redacted. Object arguments go through the shared
 * redaction classes, so tokens, emails and passwords never appear. Responses
 * are unchanged; only what is logged changes.
 */

/** Request context for auth log lines; the backend runs each request inside it at slot ③. */
export const authRequestContext = new AsyncLocalStorage<{ requestId?: string }>()

function errorFields(value: unknown): Record<string, unknown> | undefined {
	if (!(value instanceof Error)) return undefined
	const code =
		(value as { code?: unknown }).code ??
		(value as { status?: unknown }).status ??
		(value.cause as { code?: unknown } | undefined)?.code
	return {
		name: value.name,
		...(code !== undefined ? { code: String(code) } : {}),
		message: redactParams(value.message),
		...(value.cause instanceof Error ? { cause: redactParams(value.cause.message) } : {}),
	}
}

export function createJsonAuthLogger(
	write: (line: string) => void = line => process.stdout.write(`${line}\n`)
): AuthLogger {
	return {
		log: (level, message, ...args) => {
			const error = args.map(errorFields).find(Boolean)
			const details = args
				.filter(arg => !(arg instanceof Error))
				.map(arg => (typeof arg === "string" ? redactParams(arg) : redact(arg)))
			write(
				JSON.stringify({
					level,
					time: new Date().toISOString(),
					context: "BetterAuth",
					requestId: authRequestContext.getStore()?.requestId,
					msg: redactParams(message),
					...(error ? { error } : {}),
					...(details.length ? { details } : {}),
				})
			)
		},
	}
}

/**
 * Hooks `config.ts` reads from `globalThis` without importing this file
 * (existing tests load `config.ts` with a fixed import list). The key must
 * match `AUTH_HOOKS_KEY` in `config.ts`.
 */
export const AUTH_HOOKS_KEY = Symbol.for("quanby.auth.structured-logging-hooks")

export type AuthLoggingHooks = {
	logger: AuthLogger
	wrapAdapter: <T extends object>(adapter: T) => T
}

/** Call before the first `getAuth()`. Only for LOG_FORMAT=json. */
export function installStructuredAuthLogging(write?: (line: string) => void): void {
	const hooks: AuthLoggingHooks = {
		logger: createJsonAuthLogger(write),
		wrapAdapter: withSafeDatabaseErrors,
	}
	;(globalThis as Record<symbol, unknown>)[AUTH_HOOKS_KEY] = hooks
}
