export type CompanyIssuingScope = "goods_only" | "services_only" | "goods_and_services"

export const DEFAULT_ISSUING_SCOPE: CompanyIssuingScope = "goods_and_services"

export function normalizeIssuingScope(value: unknown): CompanyIssuingScope {
	const normalized = String(value ?? "")
		.trim()
		.toLowerCase()

	if (normalized === "goods_only" || normalized === "goods" || normalized === "goods only") {
		return "goods_only"
	}
	if (
		normalized === "services_only" ||
		normalized === "service" ||
		normalized === "services" ||
		normalized === "service only" ||
		normalized === "services only"
	) {
		return "services_only"
	}
	return DEFAULT_ISSUING_SCOPE
}

export function birDocumentTitleForScope(scope: unknown) {
	const issuingScope = normalizeIssuingScope(scope)
	if (issuingScope === "goods_only") return "Sales Invoice"
	if (issuingScope === "services_only") return "Service Invoice"
	return "Invoice"
}

export function birTemplateTitleForScope(scope: unknown) {
	return `${birDocumentTitleForScope(scope)} Template`
}
