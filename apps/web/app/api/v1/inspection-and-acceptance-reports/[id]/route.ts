import { NextResponse, type NextRequest } from "next/server"

import { buildInspectionAndAcceptanceReportsUrl } from "@/app/api/_lib/backend-url"

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
	try {
		const backendBase = buildInspectionAndAcceptanceReportsUrl()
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
		const backendBase = buildInspectionAndAcceptanceReportsUrl()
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
		const backendBase = buildInspectionAndAcceptanceReportsUrl()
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
