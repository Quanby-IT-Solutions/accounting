import { getApiUrl } from "@/core/lib/utils"
import { env } from "@/env"

export function buildVersionedBackendApiBase() {
	if (env.NODE_ENV === "production" && !env.API_BASE_URL && !env.BACKEND_URL) {
		throw new Error("Configure API_BASE_URL or BACKEND_URL for the backend service")
	}
	return getApiUrl()
}

export function buildInspectionAndAcceptanceReportsUrl() {
	return `${buildVersionedBackendApiBase()}/inspection-and-acceptance-reports`
}
