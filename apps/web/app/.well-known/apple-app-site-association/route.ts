import { NextResponse } from "next/server"

import { appleAppSiteAssociation } from "@/features/app-links/lib/well-known"
import { env } from "@/env"

export const dynamic = "force-dynamic"

/** DLV-4: iOS Universal Links verification; 404 unless the env key is set. */
export function GET() {
	const body = appleAppSiteAssociation(env.APP_LINK_IOS_APP_IDS)
	if (!body) return new NextResponse(null, { status: 404 })
	return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } })
}
