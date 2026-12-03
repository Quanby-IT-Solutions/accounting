import { NextResponse, type NextRequest } from "next/server"

import { buildVersionedBackendApiBase } from "@/app/api/_lib/backend-url"

const FORWARDED_REQUEST_HEADERS = [
	"accept",
	"authorization",
	"content-type",
	"cookie",
	"origin",
	"referer",
	"user-agent",
	"x-terminal-id",
	"x-workspace-company-id",
	"x-workspace-user-id",
	"x-workspace-branch-id",
] as const

const SKIPPED_RESPONSE_HEADERS = new Set([
	"connection",
	"content-encoding",
	"content-length",
	"keep-alive",
	"set-cookie",
	"transfer-encoding",
	"upgrade",
])

function splitSetCookieHeader(header: string) {
	return header
		.split(/,(?=\s*[^;,]+=)/g)
		.map(cookie => cookie.trim())
		.filter(Boolean)
}

function getSetCookieHeaders(headers: Headers) {
	const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] }
	if (typeof withGetSetCookie.getSetCookie === "function") return withGetSetCookie.getSetCookie()

	const header = headers.get("set-cookie")
	return header ? splitSetCookieHeader(header) : []
}

function buildResponseHeaders(source: Headers) {
	const headers = new Headers()

	source.forEach((value, key) => {
		if (!SKIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) headers.set(key, value)
	})

	for (const cookie of getSetCookieHeaders(source)) {
		headers.append("set-cookie", cookie)
	}

	return headers
}

export async function proxySetupRequest(request: NextRequest, backendPath: string) {
	try {
		const query = request.nextUrl.search ?? ""
		const backendUrl = `${buildVersionedBackendApiBase()}/${backendPath}${query}`
		const headers = new Headers()

		for (const key of FORWARDED_REQUEST_HEADERS) {
			const value = request.headers.get(key)
			if (value) headers.set(key, value)
		}

		const method = request.method.toUpperCase()
		const hasBody = !["GET", "HEAD"].includes(method)
		const response = await fetch(backendUrl, {
			method,
			headers,
			body: hasBody ? await request.arrayBuffer() : undefined,
			cache: "no-store",
			signal: request.signal,
		})

		const responseBody = [204, 304].includes(response.status) ? null : await response.arrayBuffer()
		return new NextResponse(responseBody, {
			status: response.status,
			headers: buildResponseHeaders(response.headers),
		})
	} catch (error) {
		const message = error instanceof Error ? error.message : "Backend setup request failed."
		return NextResponse.json({ message }, { status: 502 })
	}
}
