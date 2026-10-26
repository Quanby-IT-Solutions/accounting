import { notFound } from "next/navigation"

import { ProductPageCapture } from "@/features/landing/components/product-page-capture"
import { env } from "@/env"

export default async function DesignPreviewPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string }>
}) {
	if (env.NODE_ENV !== "development") notFound()
	const { page } = await searchParams
	return <ProductPageCapture page={page === "invoice" ? "invoice" : "dashboard"} />
}
