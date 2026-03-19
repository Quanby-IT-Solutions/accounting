import { NextResponse, type NextRequest } from "next/server"

function buildBackendUrl() {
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
	return `${apiBase}/${version}/inspection-and-acceptance-reports`
}

export async function GET(request: NextRequest) {
	try {
		const backendUrl = buildBackendUrl()
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(backendUrl, {
			headers: { cookie },
			cache: "no-store",
		})
		const data = await res.text()
		return new NextResponse(data, {
			status: res.status,
			headers: { "Content-Type": "application/json" },
		})
	} catch (err) {
		const message = err instanceof Error ? err.message : "Backend unreachable"
		return NextResponse.json({ error: message }, { status: 502 })
	}
}

export async function POST(request: NextRequest) {
	try {
		const backendUrl = buildBackendUrl()
		const cookie = request.headers.get("cookie") ?? ""
		const body = await request.text()
		const res = await fetch(backendUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json", cookie },
			body,
		})
		const data = await res.text()
		return new NextResponse(data, {
			status: res.status,
			headers: { "Content-Type": "application/json" },
		})
	} catch (err) {
		const message = err instanceof Error ? err.message : "Backend unreachable"
		return NextResponse.json({ error: message }, { status: 502 })
	}
}
