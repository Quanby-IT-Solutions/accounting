import { BRAND_NAME } from "@repo/contracts/product-identity"

export function InvoiceLogoLoader() {
	return (
		<div role="status" className="invoice-loading-screen">
			<span aria-hidden="true" className="invoice-logo-artwork" />
			<span className="sr-only">Loading {BRAND_NAME}…</span>
		</div>
	)
}
