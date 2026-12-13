import { SearchPage } from "@/features/landing/components/marketing-knowledge"
import { marketingMetadata } from "@/features/landing/lib/marketing-metadata"

export const metadata = marketingMetadata("/search", "Search · Help Center | invoices.ph")

export default async function Search({
	searchParams,
}: {
	searchParams: Promise<{
		q?: string | string[]
		audience?: string | string[]
		status?: string | string[]
	}>
}) {
	const { q, audience, status } = await searchParams

	return (
		<SearchPage
			query={typeof q === "string" ? q : undefined}
			audience={typeof audience === "string" ? audience : undefined}
			status={typeof status === "string" ? status : undefined}
		/>
	)
}
