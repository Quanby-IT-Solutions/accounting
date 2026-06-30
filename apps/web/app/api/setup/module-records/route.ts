import type { NextRequest } from "next/server"

import { proxySetupRequest } from "../_lib/proxy"

export async function GET(request: NextRequest) {
	return proxySetupRequest(request, "setup/module-records")
}
