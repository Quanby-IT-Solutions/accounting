import type { NextRequest } from "next/server"

import { proxySetupRequest } from "@/app/api/setup/_lib/proxy"

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	return proxySetupRequest(request, `workspace-data/financial-statement/${encodeURIComponent(id)}`)
}
