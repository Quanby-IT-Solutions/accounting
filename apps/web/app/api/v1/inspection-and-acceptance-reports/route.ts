import { type NextRequest, NextResponse } from "next/server"

const BACKEND_URL = `${process.env.NEXT_PUBLIC_API_BASE_URL}/${process.env.NEXT_PUBLIC_API_VERSION}/inspection-and-acceptance-reports`

export async function GET(request: NextRequest) {
	try {
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(BACKEND_URL, {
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
		const cookie = request.headers.get("cookie") ?? ""
		const body = await request.text()
		const res = await fetch(BACKEND_URL, {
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
