import { NextResponse, type NextRequest } from "next/server"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import { getApiUrl } from "@/core/lib/utils"

export async function POST(request: NextRequest) {
	const body = await request.text()
	const cookieHeader = await getCookieHeader()

	try {
		const response = await fetch(`${getApiUrl()}/setup/save-step`, {
			method: "POST",
			headers: {
				"Content-Type": request.headers.get("content-type") ?? "application/json",
				"cookie": cookieHeader,
			},
			body,
			cache: "no-store",
		})

		const payload = await response.text()
		return new NextResponse(payload, {
			status: response.status,
			headers: {
				"Content-Type": response.headers.get("content-type") ?? "application/json",
			},
		})
	} catch {
		return NextResponse.json(
			{ message: "Unable to reach setup service. Please try again." },
			{ status: 502 }
		)
	}
}
