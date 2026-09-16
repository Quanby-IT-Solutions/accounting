import type { NextRequest } from "next/server"

import { proxySetupRequest } from "@/app/api/setup/_lib/proxy"

export async function GET(request: NextRequest) {
	return proxySetupRequest(request, "workspace-data/document-series")
}

export async function POST(request: NextRequest) {
	return proxySetupRequest(request, "workspace-data/document-series")
}

export async function PATCH(request: NextRequest) {
	return proxySetupRequest(request, "workspace-data/document-series")
}

export async function DELETE(request: NextRequest) {
	return proxySetupRequest(request, "workspace-data/document-series")
}
