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
		// The signer is trusted; this is not a client-controlled destination. A
		// redirect keeps file bytes out of the Next.js application process.
		return NextResponse.redirect(payload.url, { status: 302, headers })
	} catch {
		return new NextResponse(null, { status: 502, headers })
	}
}
