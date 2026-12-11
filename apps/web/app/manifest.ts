import type { MetadataRoute } from "next"

import { BRAND_NAME } from "@repo/contracts/product-identity"

export default function manifest(): MetadataRoute.Manifest {
	return {
		id: "/",
		name: BRAND_NAME,
		short_name: BRAND_NAME,
		description: `Prepare and synchronize invoice drafts with ${BRAND_NAME}.`,
		start_url: "/accounting/sales-invoice",
		scope: "/",
		display: "standalone",
		background_color: "#ffffff",
		theme_color: "#0B3C2F",
		icons: [
			{ src: "/invoices-ph-icons/icon-192.png", sizes: "192x192", type: "image/png" },
			{ src: "/invoices-ph-icons/icon-512.png", sizes: "512x512", type: "image/png" },
		],
	}
}
