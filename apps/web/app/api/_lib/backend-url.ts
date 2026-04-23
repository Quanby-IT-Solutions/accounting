import { getApiUrl } from "@/core/lib/utils"

export function buildVersionedBackendApiBase() {
	return getApiUrl()
}

export function buildInspectionAndAcceptanceReportsUrl() {
	return `${getApiUrl()}/inspection-and-acceptance-reports`
}
