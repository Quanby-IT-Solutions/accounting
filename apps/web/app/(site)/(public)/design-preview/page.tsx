import { notFound } from "next/navigation"

export default async function DesignPreviewPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string; motion?: string }>
}) {
	// Next.js replaces this build-time constant, excluding the demo capture graph
	// (including its display-only session) from production browser bundles.
	// eslint-disable-next-line no-restricted-properties
	if (process.env.NODE_ENV === "development") {
		const { page, motion } = await searchParams
		if (page === "landing") {
			const { AccountingLanding } = await import("@/features/landing/components/accounting-landing")
			return <AccountingLanding />
		}
		const { ProductPageCapture } =
			await import("@/features/landing/components/product-page-capture")
		return (
			<ProductPageCapture
				page={
					page === "invoice" || page === "purchases" || page === "books" || page === "bir"
						? page
						: "dashboard"
				}
				animate={motion === "1"}
			/>
		)
	}
	notFound()
}
