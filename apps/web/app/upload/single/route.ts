import { NextResponse, type NextRequest } from "next/server"

import { getCookieHeader } from "@/core/lib/cookie-utils"
import { getApiUrl } from "@/core/lib/utils"

export async function POST(request: NextRequest) {
	const folder = request.nextUrl.searchParams.get("folder")
	const targetUrl = new URL(`${getApiUrl()}/upload/single`)
	if (folder) targetUrl.searchParams.set("folder", folder)

	try {
		const maxBytes = 5 * 1024 * 1024 + 128 * 1024
		const contentType = request.headers.get("content-type") ?? ""
		if (!contentType.startsWith("multipart/form-data;"))
			return NextResponse.json({ message: "A multipart upload is required." }, { status: 400 })
		if (Number(request.headers.get("content-length") ?? 0) > maxBytes)
			return NextResponse.json({ message: "The upload is too large." }, { status: 413 })
		let received = 0
		const body = request.body?.pipeThrough(
			new TransformStream({
				transform(chunk, controller) {
					received += chunk.byteLength
					if (received > maxBytes) throw new Error("Upload size limit exceeded")
					controller.enqueue(chunk)
				},
			})
		)
		const response = await fetch(targetUrl, {
			method: "POST",
			headers: {
				"cookie": await getCookieHeader(),
				"content-type": contentType,
				...(request.headers.get("origin") ? { origin: request.headers.get("origin")! } : {}),
			},
			body,
			duplex: "half",
			signal: request.signal,
			cache: "no-store",
		} as RequestInit & { duplex: "half" })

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
