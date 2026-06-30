import { NextResponse, type NextRequest } from "next/server"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import { getApiUrl } from "@/core/lib/utils"

export async function POST(request: NextRequest) {
	const folder = request.nextUrl.searchParams.get("folder")
	const targetUrl = new URL(`${getApiUrl()}/upload/single`)
	if (folder) targetUrl.searchParams.set("folder", folder)

	try {
		const formData = await request.formData()
		const response = await fetch(targetUrl, {
			method: "POST",
			headers: {
				cookie: await getCookieHeader(),
			},
			body: formData,
			cache: "no-store",
		})

		const payload = await response.text()
		return new NextResponse(payload, {
			status: response.status,
			headers: {
				"Content-Type": response.headers.get("content-type") ?? "application/json",
			},
		})
	} catch (error) {
		console.error("[upload/single] Failed to proxy upload.", error)
		return NextResponse.json({ message: "Unable to upload file." }, { status: 502 })
	}
}
