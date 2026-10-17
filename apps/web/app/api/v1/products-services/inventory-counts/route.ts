import type { NextRequest } from "next/server"

import { proxySetupRequest } from "@/app/api/setup/_lib/proxy"

export async function POST(request: NextRequest) {
	return proxySetupRequest(request, "workspace-data/products-services/inventory-counts")
}
