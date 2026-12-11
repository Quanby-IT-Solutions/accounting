import { redactSqlParams } from "@repo/observability"

/**
 * Database errors without their bound values (AUTH-4). From the template's
 * `packages/auth/src/safe-database-errors.ts` (PR #66).
 *
 * Drizzle's `DrizzleQueryError` puts the query's bound values in its message
 * (`params: ...`) and on `.params`, and the pg cause can repeat them in
 * `detail`. Those values can be a reset token or an email. Used only when
 * `LOG_FORMAT=json` (see `auth-log-hooks.ts`).
 */
export function safeDatabaseError(error: unknown): unknown {
	if (!(error instanceof Error)) return error
	const cause =
		error.cause instanceof Error ? new Error(redactSqlParams(error.cause.message)) : undefined
	const safe = new Error(redactSqlParams(error.message), cause ? { cause } : undefined)
	safe.name = error.name
	const code =
		(error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code
	if (code !== undefined) Object.assign(safe, { code })
	if (error.stack) safe.stack = redactSqlParams(error.stack)
	return safe
}

/** The adapter with every method's failure passed through {@link safeDatabaseError}. */
export function withSafeDatabaseErrors<T extends object>(adapter: T): T {
	return new Proxy(adapter, {
		get(target, property, receiver) {
			const value: unknown = Reflect.get(target, property, receiver)
			if (typeof value !== "function") return value
			return (...args: unknown[]) => {
				try {
					const result: unknown = value.apply(target, args)
					return result instanceof Promise
						? result.catch((error: unknown) => {
								throw safeDatabaseError(error)
							})
						: result
				} catch (error) {
					throw safeDatabaseError(error)
				}
			}
		},
	})
}
