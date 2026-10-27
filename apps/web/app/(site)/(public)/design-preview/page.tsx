import { notFound } from "next/navigation"

export default async function DesignPreviewPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string }>
}) {
	// Next.js replaces this build-time constant, excluding the demo capture graph
	// (including its display-only session) from production browser bundles.
	// eslint-disable-next-line no-restricted-properties
	if (process.env.NODE_ENV === "development") {
		const { ProductPageCapture } =
			await import("@/features/landing/components/product-page-capture")
		const { page } = await searchParams
		return <ProductPageCapture page={page === "invoice" ? "invoice" : "dashboard"} />
	}
	notFound()
}
