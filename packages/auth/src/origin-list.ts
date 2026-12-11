/**
 * Origin-list diagnostics (AUTH-5). Adapted from the template's
 * `packages/auth/src/origin-list.ts`.
 *
 * `CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS` are compared with a
 * browser's `Origin` header, which is always `scheme://host[:port]`. An entry
 * with a trailing slash, a path, a query or no scheme can never match, and the
 * only symptom is `Request origin is not permitted` (docs/authentication.md).
 *
 * This only **diagnoses**. Entries are still split, trimmed and matched exactly
 * as before by the existing code; nothing here rewrites, removes or rejects
 * them, and it never throws, so startup can't fail because of it.
 */

export type OriginDiagnostic = { list: string; entry: string; problem: string; suggestion?: string }

/** Splits like today's code: on ",", trimmed, empty entries dropped. */
export function parseOriginList(raw: string | undefined): string[] {
	return (raw ?? "")
		.split(",")
		.map(origin => origin.trim())
		.filter(Boolean)
}

/** Problems with one entry, or null when it can match a browser Origin. */
export function diagnoseOrigin(entry: string): { problem: string; suggestion?: string } | null {
	if (entry === "*") return null
	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(entry)) {
		const guess = safeOrigin(`https://${entry}`)
		return {
			problem: "has no scheme (http:// or https://)",
			...(guess ? { suggestion: guess } : {}),
		}
	}
	let url: URL
	try {
		url = new URL(entry)
	} catch {
		return { problem: "is not a valid URL" }
	}
	if (url.protocol !== "http:" && url.protocol !== "https:")
		return { problem: `uses ${url.protocol} instead of http or https` }
	const problems: string[] = []
	if (url.username || url.password) problems.push("contains credentials")
	if (url.pathname !== "/") problems.push(`has a path (${url.pathname})`)
	else if (entry.replace(/[?#].*$/, "").endsWith("/")) problems.push("has a trailing slash")
	if (url.search) problems.push("has a query")
	if (url.hash) problems.push("has a fragment")
	if (problems.length === 0) return null
	return { problem: problems.join(", "), suggestion: url.origin }
}

function safeOrigin(value: string): string | undefined {
	try {
		return new URL(value).origin
	} catch {
		return undefined
	}
}

/** One diagnostic per entry that can never match. Never throws. */
export function diagnoseOriginList(list: string, raw: string | undefined): OriginDiagnostic[] {
	try {
		return parseOriginList(raw).flatMap(entry => {
			const result = diagnoseOrigin(entry)
			return result ? [{ list, entry, ...result }] : []
		})
	} catch {
		return []
	}
}

/** Hides `user:password@` so a misconfigured entry never puts credentials in the log. */
function maskCredentials(entry: string): string {
	return entry.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1***@")
}

export function formatOriginDiagnostic(d: OriginDiagnostic): string {
	const fix = d.suggestion ? ` Use "${d.suggestion}".` : ""
	return `[origins] ${d.list} entry "${maskCredentials(d.entry)}" ${d.problem}, so it can never match a browser Origin.${fix} It is still used exactly as written.`
}

/** Logs one warning per entry that can never match. Logs nothing for well-formed lists. */
export function warnAboutOriginLists(
	env: Readonly<Record<string, string | undefined>>,
	warn: (message: string) => void
): void {
	for (const list of ["CORS_ORIGINS", "BETTER_AUTH_TRUSTED_ORIGINS"] as const) {
		for (const diagnostic of diagnoseOriginList(list, env[list]))
			warn(formatOriginDiagnostic(diagnostic))
	}
}
