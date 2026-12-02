import type { Metadata } from "next"

export const metadata: Metadata = {
	title: "Invoice | Quanby E-Invoicing",
	robots: { index: false, follow: false, noarchive: true },
	referrer: "no-referrer",
}

export default function BuyerInvoiceLayout({ children }: { children: React.ReactNode }) {
	return children
}
