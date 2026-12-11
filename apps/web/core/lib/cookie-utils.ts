import { cookies, headers } from "next/headers"

/**
 * Gets the cookie header from the current request.
 *
 * This is used for server-side API calls that need to forward authentication cookies
 * to the backend.
 *
 * @returns Promise<string> - Cookie header string or empty string if no cookies
 */
export async function getCookieHeader(): Promise<string> {
	const cookieStore = await cookies()
	return cookieStore
		.getAll()
		.map(cookie => `${cookie.name}=${cookie.value}`)
		.join("; ")
}

/**
 * AUTH-2: the single client address for server-side backend calls, so that
 * server-rendered requests aren't all keyed to the web container. Callers use
 * it only when FORWARD_CLIENT_ADDRESS=true. It forwards the rightmost
 * X-Forwarded-For entry, which the gateway nginx set.
 */
export async function getClientAddressHeaders(): Promise<Record<string, string>> {
	const last = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim()
	return last && last.length <= 45 && /^[0-9A-Fa-f:.]+$/.test(last)
		? { "x-forwarded-for": last }
		: {}
}
