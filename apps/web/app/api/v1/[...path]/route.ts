import { NextResponse, type NextRequest } from "next/server"

function buildBackendBaseUrl() {
	const rawBase =
		process.env.API_BASE_URL ??
		process.env.NEXT_PUBLIC_API_BASE_URL ??
		process.env.BACKEND_URL ??
		""
	const rawVersion = process.env.API_VERSION ?? process.env.NEXT_PUBLIC_API_VERSION ?? "v1"
	const base = rawBase.replace(/\/+$/, "")

	if (!base) {
		throw new Error(
			"Missing API base URL. Set API_BASE_URL or NEXT_PUBLIC_API_BASE_URL in web env."
		)
	}

	const version = rawVersion.replace(/^\/+|\/+$/g, "")
	const apiBase = /\/api$/i.test(base) ? base : `${base}/api`
	return `${apiBase}/${version}`
}

async function proxy(request: NextRequest, params: { path: string[] }) {
	try {
		const backendBase = buildBackendBaseUrl()
		const path = params.path.join("/")
		const query = request.nextUrl.search ?? ""
		const backendUrl = `${backendBase}/${path}${query}`

		const headers = new Headers()
		const contentType = request.headers.get("content-type")
		const authorization = request.headers.get("authorization")
		const cookie = request.headers.get("cookie")

		if (contentType) headers.set("content-type", contentType)
		if (authorization) headers.set("authorization", authorization)
		if (cookie) headers.set("cookie", cookie)

		const method = request.method.toUpperCase()
		const hasBody = !["GET", "HEAD"].includes(method)
		const body = hasBody ? await request.text() : undefined

		const response = await fetch(backendUrl, {
			method,
			headers,
			body,
			cache: "no-store",
		})

		const text = await response.text()
		return new NextResponse(text, {
			status: response.status,
			headers: {
				"Content-Type": response.headers.get("Content-Type") ?? "application/json",
			},
		})
	} catch (error) {
		const message = error instanceof Error ? error.message : "Backend proxy request failed."
		return NextResponse.json({ error: message }, { status: 502 })
	}
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	return proxy(request, await params)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	return proxy(request, await params)
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	return proxy(request, await params)
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	return proxy(request, await params)
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	return proxy(request, await params)
}

