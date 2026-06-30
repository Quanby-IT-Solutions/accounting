import type { NextRequest } from "next/server"

import { proxySetupRequest } from "../../setup/_lib/proxy"

export async function POST(request: NextRequest) {
	return proxySetupRequest(request, "accounting/opening-trial-balance")
}
