const DEFAULT_RETURN_PATH = "/dashboard"
const BLOCKED_PREFIXES = ["/login", "/register", "/force-password-change"]

/** Keep an in-app path and query. External, protocol-relative, and auth URLs fall back to the dashboard. */
export function safeReturnPath(value: string | null | undefined): string {
	if (typeof value !== "string") return DEFAULT_RETURN_PATH
	const text = value.trim()
	if (!text.startsWith("/") || text.startsWith("//") || text.length > 2000)
		return DEFAULT_RETURN_PATH
	if (text.includes("\\") || text.includes("\0") || /\s/.test(text)) return DEFAULT_RETURN_PATH
	const withoutHash = text.split("#")[0] ?? text
	const queryIndex = withoutHash.indexOf("?")
	const pathname = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex)
	const search = queryIndex === -1 ? "" : withoutHash.slice(queryIndex)
	if (!pathname.startsWith("/") || pathname.includes("//")) return DEFAULT_RETURN_PATH
	let decoded = pathname
	try {
		decoded = decodeURIComponent(pathname)
	} catch {
		return DEFAULT_RETURN_PATH
	}
	if (
		!decoded.startsWith("/") ||
		decoded.startsWith("//") ||
		decoded.includes("\\") ||
		decoded.includes("://")
	)
		return DEFAULT_RETURN_PATH
	if (BLOCKED_PREFIXES.some(prefix => decoded === prefix || decoded.startsWith(`${prefix}/`)))
		return DEFAULT_RETURN_PATH
	return `${pathname}${search}`
}

export function redirectQueryValue(search: string | null | undefined): string | null {
	if (typeof search !== "string" || search.length === 0) return null
	const query = search.startsWith("?") ? search.slice(1) : search
	for (const part of query.split("&")) {
		const separator = part.indexOf("=")
		const key = separator === -1 ? part : part.slice(0, separator)
		if (key !== "redirect") continue
		const value = separator === -1 ? "" : part.slice(separator + 1)
		try {
			return decodeURIComponent(value.replace(/\+/g, " "))
		} catch {
			return null
		}
	}
	return null
}

export function loginRedirectPath(returnTo: string): string {
	return `/login?redirect=${encodeURIComponent(safeReturnPath(returnTo))}`
}

export function passwordChangeRedirectPath(returnTo: string): string {
	return `/force-password-change?redirect=${encodeURIComponent(safeReturnPath(returnTo))}`
}

/** Carry the original page through a workspace redirect without nesting the same path. */
export function withReturnQuery(path: string, returnTo: string): string {
	const safe = safeReturnPath(returnTo)
	if (safe === DEFAULT_RETURN_PATH) return path
	const pathOnly = path.split("?")[0] ?? path
	const returnOnly = safe.split("?")[0] ?? safe
	if (pathOnly === returnOnly) return path
	return `${path}${path.includes("?") ? "&" : "?"}redirect=${encodeURIComponent(safe)}`
}
