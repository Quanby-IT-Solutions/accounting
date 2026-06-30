import type { NextRequest } from "next/server"

import { proxySetupRequest } from "../_lib/proxy"

export async function POST(request: NextRequest) {
	return proxySetupRequest(request, "setup/save-step")
}
