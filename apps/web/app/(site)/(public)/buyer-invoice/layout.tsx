import type { Metadata } from "next"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

export const metadata: Metadata = {
	title: `Invoice | ${PRODUCT_IDENTITY}`,
	robots: { index: false, follow: false, noarchive: true },
	referrer: "no-referrer",
}

export default function BuyerInvoiceLayout({ children }: { children: React.ReactNode }) {
	return children
}
