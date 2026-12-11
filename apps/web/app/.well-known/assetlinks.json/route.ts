import { NextResponse } from "next/server"

import { assetLinks } from "@/features/app-links/lib/well-known"
import { env } from "@/env"

export const dynamic = "force-dynamic"

/** DLV-4: Android App Links verification; 404 unless both env keys are set. */
export function GET() {
	const body = assetLinks(
		env.APP_LINK_ANDROID_PACKAGE,
		env.APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS
	)
	if (!body) return new NextResponse(null, { status: 404 })
	return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } })
}
