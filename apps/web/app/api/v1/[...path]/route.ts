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
	return header.split(/,(?=\s*[^;,]+=)/g).map(cookie => cookie.trim()).filter(Boolean)
}

function getSetCookieHeaders(headers: Headers) {
	const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] }
	if (typeof withGetSetCookie.getSetCookie === "function") {
		return withGetSetCookie.getSetCookie()
	}

	const header = headers.get("set-cookie")
	return header ? splitSetCookieHeader(header) : []
}

function buildResponseHeaders(source: Headers) {
	const headers = new Headers()

	source.forEach((value, key) => {
		if (!SKIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
			headers.set(key, value)
		}
	})

	for (const cookie of getSetCookieHeaders(source)) {
		headers.append("set-cookie", cookie)
	}

	return headers
}

async function proxy(request: NextRequest, params: { path: string[] }) {
	try {
		const backendBase = buildVersionedBackendApiBase()
		const path = params.path.join("/")
		const query = request.nextUrl.search ?? ""
		const backendUrl = `${backendBase}/${path}${query}`

		const headers = new Headers()

		for (const key of FORWARDED_REQUEST_HEADERS) {
			const value = request.headers.get(key)
			if (value) headers.set(key, value)
		}

		const method = request.method.toUpperCase()
		const hasBody = !["GET", "HEAD"].includes(method)
		const body = hasBody ? await request.arrayBuffer() : undefined

		const response = await fetch(backendUrl, {
			method,
			headers,
			body,
			cache: "no-store",
		})

		const responseBody = [204, 304].includes(response.status) ? null : await response.arrayBuffer()
		return new NextResponse(responseBody, {
			status: response.status,
			headers: buildResponseHeaders(response.headers),
		})
	} catch (error) {
		const message = error instanceof Error ? error.message : "Backend proxy request failed."
		return NextResponse.json({ error: message }, { status: 502 })
	}
}

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ path: string[] }> }
) {
	return proxy(request, await params)
}

export async function POST(
	request: NextRequest,
	{ params }: { params: Promise<{ path: string[] }> }
) {
	return proxy(request, await params)
}

export async function PUT(
	request: NextRequest,
	{ params }: { params: Promise<{ path: string[] }> }
) {
	return proxy(request, await params)
}

export async function PATCH(
	request: NextRequest,
	{ params }: { params: Promise<{ path: string[] }> }
) {
	return proxy(request, await params)
}

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ path: string[] }> }
) {
	return proxy(request, await params)
}
