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
	"x-qlegal-api-key",
	"x-workspace-company-id",
	"x-workspace-user-id",
	"x-workspace-branch-id",
	// OBS-2: passed through only when present; the backend ignores it unless LOG_FORMAT=json.
	"x-request-id",
	// Resend webhook signature (POST /api/v1/webhooks/resend); read only by that route.
	"svix-id",
	"svix-timestamp",
	"svix-signature",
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

const PROXY_HOP_HEADER = "x-quanby-api-proxy-hop"

/**
 * AUTH-2: with FORWARD_CLIENT_ADDRESS=true, forward exactly one address: the
 * rightmost X-Forwarded-For entry, which the nearest proxy (the gateway nginx)
 * appended or set. A client-supplied chain is never passed through. Off by
 * default, so nothing is forwarded (the same as before).
 */
function trustedForwardedFor(request: NextRequest): string | null {
	// eslint-disable-next-line no-restricted-properties -- AUTH-2 opt-in flag, read raw so env.ts validation is not added to the proxy (default unchanged)
	if (process.env.FORWARD_CLIENT_ADDRESS !== "true") return null
	const last = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
	return last && last.length <= 45 && /^[0-9A-Fa-f:.]+$/.test(last) ? last : null
}
const BACKEND_TIMEOUT_MS = 120_000
const IDEMPOTENT_BROWSER_WRITES = new Set(["payments", "einvoice/offline-number-reservations"])

function proxyLoopResponse() {
	return NextResponse.json(
		{ code: "BACKEND_PROXY_LOOP", message: "Backend routing points back to the frontend." },
		{ status: 502 }
	)
}

function splitSetCookieHeader(header: string) {
	return header
		.split(/,(?=\s*[^;,]+=)/g)
		.map(cookie => cookie.trim())
		.filter(Boolean)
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
	if (request.headers.has(PROXY_HOP_HEADER)) return proxyLoopResponse()

	try {
		const backendBase = buildVersionedBackendApiBase()
		const path = params.path.join("/")
		const query = request.nextUrl.search ?? ""
		const backendUrl = `${backendBase}/${path}${query}`
		if (new URL(backendUrl).origin === request.nextUrl.origin) return proxyLoopResponse()

		const headers = new Headers()

		for (const key of FORWARDED_REQUEST_HEADERS) {
			const value = request.headers.get(key)
			if (value) headers.set(key, value)
		}
		headers.set(PROXY_HOP_HEADER, "1")
		const clientAddress = trustedForwardedFor(request)
		if (clientAddress) headers.set("x-forwarded-for", clientAddress)

		const method = request.method.toUpperCase()
		if (method === "POST" && IDEMPOTENT_BROWSER_WRITES.has(path)) {
			const idempotencyKey = request.headers.get("idempotency-key")
			if (idempotencyKey) headers.set("idempotency-key", idempotencyKey)
		}
		const hasBody = !["GET", "HEAD"].includes(method)
		const body = hasBody ? await request.arrayBuffer() : undefined

		const response = await fetch(backendUrl, {
			method,
			headers,
			body,
			cache: "no-store",
			redirect: "manual",
			signal: AbortSignal.any([request.signal, AbortSignal.timeout(BACKEND_TIMEOUT_MS)]),
		})

		const responseBody = [204, 304].includes(response.status) ? null : await response.arrayBuffer()
		return new NextResponse(responseBody, {
			status: response.status,
			headers: buildResponseHeaders(response.headers),
		})
	} catch {
		return NextResponse.json(
			{ code: "BACKEND_UNAVAILABLE", message: "The backend service is unavailable." },
			{ status: 502 }
		)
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
