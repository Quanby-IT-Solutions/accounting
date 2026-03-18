import { type NextRequest, NextResponse } from "next/server"

const BACKEND_BASE = `${process.env.NEXT_PUBLIC_API_BASE_URL}/${process.env.NEXT_PUBLIC_API_VERSION}/inspection-and-acceptance-reports`

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
	try {
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(`${BACKEND_BASE}/${id}`, {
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

export async function PATCH(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> }
) {
	try {
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const body = await request.text()
		const res = await fetch(`${BACKEND_BASE}/${id}`, {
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
		const { id } = await params
		const cookie = request.headers.get("cookie") ?? ""
		const res = await fetch(`${BACKEND_BASE}/${id}`, {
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
