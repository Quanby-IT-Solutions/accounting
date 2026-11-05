import { notFound } from "next/navigation"

export default async function BiDesignPreviewPage() {
	// The preview graph and its display-only fixtures are excluded from production.
	// eslint-disable-next-line no-restricted-properties
	if (process.env.NODE_ENV === "development") {
		const { CompanyBiDesignPreview } =
			await import("@/features/bi-analytics/preview/company-bi-design-preview")
		return <CompanyBiDesignPreview />
	}
	notFound()
}
