import { env } from "../../../env"

function getBackendApiBase() {
	const rawBase = env.API_BASE_URL ?? env.NEXT_PUBLIC_API_BASE_URL ?? env.BACKEND_URL ?? ""
	const rawVersion = env.API_VERSION ?? env.NEXT_PUBLIC_API_VERSION ?? "v1"
	const base = rawBase.replace(/\/+$/, "")

	if (!base) {
		throw new Error(
			"Missing API base URL. Set API_BASE_URL, BACKEND_URL, or NEXT_PUBLIC_API_BASE_URL in web env."
		)
	}

	const version = rawVersion.replace(/^\/+|\/+$/g, "")
	const apiBase = /\/api$/i.test(base) ? base : `${base}/api`
	return `${apiBase}/${version}`
}

export function buildVersionedBackendApiBase() {
	return getBackendApiBase()
}

export function buildInspectionAndAcceptanceReportsUrl() {
	return `${getBackendApiBase()}/inspection-and-acceptance-reports`
}
