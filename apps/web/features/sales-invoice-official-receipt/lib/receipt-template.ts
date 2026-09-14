import {
	DEFAULT_RECEIPT_TEMPLATE,
	RECEIPT_TEMPLATE_STORAGE_KEY,
	sanitizeReceiptTemplate,
	type ReceiptTemplateSettings,
} from "@repo/contracts/receipt-template"

// Preview and backend PDF rendering share one document template.
export * from "@repo/contracts/receipt-template"

export function readReceiptTemplateFromStorage() {
	if (typeof window === "undefined") return DEFAULT_RECEIPT_TEMPLATE
	try {
		const raw = window.localStorage.getItem(RECEIPT_TEMPLATE_STORAGE_KEY)
		if (!raw) return DEFAULT_RECEIPT_TEMPLATE
		return sanitizeReceiptTemplate(JSON.parse(raw) as Partial<ReceiptTemplateSettings>)
	} catch {
		return DEFAULT_RECEIPT_TEMPLATE
	}
}

export function writeReceiptTemplateToStorage(template: ReceiptTemplateSettings) {
	window.localStorage.setItem(
		RECEIPT_TEMPLATE_STORAGE_KEY,
		JSON.stringify(sanitizeReceiptTemplate(template))
	)
	window.dispatchEvent(new Event("quanby:receipt-template-updated"))
}
