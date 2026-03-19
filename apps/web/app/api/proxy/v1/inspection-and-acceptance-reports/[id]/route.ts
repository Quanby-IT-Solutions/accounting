import { NextResponse, type NextRequest } from "next/server"

function buildBackendBase() {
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

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
	try {
		const backendBase = buildBackendBase()
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(`${backendBase}/${id}`, {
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

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
	try {
		const backendBase = buildBackendBase()
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const body = await request.text()
		const res = await fetch(`${backendBase}/${id}`, {
			method: "PATCH",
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

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> }
) {
	try {
		const backendBase = buildBackendBase()
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(`${backendBase}/${id}`, {
			method: "DELETE",
			headers: { cookie },
		})
		const data = await res.text()
		return new NextResponse(data, {
			status: res.status,
			headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
		})
	} catch (err) {
		const message = err instanceof Error ? err.message : "Backend unreachable"
		return NextResponse.json({ error: message }, { status: 502 })
	}
}
