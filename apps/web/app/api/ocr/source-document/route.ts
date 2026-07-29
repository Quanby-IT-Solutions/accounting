import { NextResponse, type NextRequest } from "next/server"

import { getApiUrl } from "@/core/lib/utils"

export async function POST(request: NextRequest) {
	try {
		const type = request.nextUrl.searchParams.get("type") ?? ""
		const formData = await request.formData()
		const response = await fetch(
			`${getApiUrl()}/ocr/source-document?type=${encodeURIComponent(type)}`,
			{
				method: "POST",
				headers: { cookie: request.headers.get("cookie") ?? "" },
				body: formData,
				cache: "no-store",
			}
		)
		const body = await response.text()
		return new NextResponse(body, {
			status: response.status,
			headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
		})
	} catch (error) {
		return NextResponse.json(
			{ error: error instanceof Error ? error.message : "OCR service unavailable." },
			{ status: 502 }
		)
	}
}
