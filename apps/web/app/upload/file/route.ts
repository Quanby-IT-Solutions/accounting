import { NextResponse, type NextRequest } from "next/server"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import { getApiUrl } from "@/core/lib/utils"

/** Stable authenticated image/file URL; S3 bearer URLs never become profile data. */
export async function GET(request: NextRequest) {
	const key = request.nextUrl.searchParams.get("key")
	if (!key || key.length > 512) return new NextResponse(null, { status: 400 })
	const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
	try {
		const url = new URL(`${getApiUrl()}/upload/presigned-download-url`)
		url.searchParams.set("key", key)
		const response = await fetch(url, {
			headers: { cookie: await getCookieHeader() },
			cache: "no-store",
		})
		if (!response.ok) return new NextResponse(null, { status: response.status, headers })
		const payload = await response.json()
		if (typeof payload.url !== "string") return new NextResponse(null, { status: 502, headers })
		if (payload.url.startsWith("/")) {
			// Local storage uses this same protected app URL. Fetch authorized bytes
			// from the backend instead of redirecting the browser back into a loop.
			const local = new URL(payload.url, "http://local.invalid")
			if (
				local.origin !== "http://local.invalid" ||
				local.pathname !== "/upload/file" ||
				local.searchParams.get("key") !== key
			)
				return new NextResponse(null, { status: 502, headers })
			const contentUrl = new URL(`${getApiUrl()}/upload/content`)
			contentUrl.searchParams.set("key", key)
			const content = await fetch(contentUrl, {
				headers: { cookie: await getCookieHeader() },
				cache: "no-store",
				redirect: "error",
				signal: request.signal,
			})
			if (!content.ok) return new NextResponse(null, { status: content.status, headers })
			const downloadHeaders = new Headers(headers)
			for (const name of ["content-type", "content-length", "content-disposition"]) {
				const value = content.headers.get(name)
				if (value) downloadHeaders.set(name, value)
			}
			return new NextResponse(content.body, { status: content.status, headers: downloadHeaders })
		}
		// The signer is trusted; this is not a client-controlled destination. A
		// redirect keeps file bytes out of the Next.js application process.
		return NextResponse.redirect(payload.url, { status: 302, headers })
	} catch {
		return new NextResponse(null, { status: 502, headers })
	}
}
