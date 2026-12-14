import { MarketingHome } from "@/features/landing/components/marketing-home"
import { marketingMetadata } from "@/features/landing/lib/marketing-metadata"

export const metadata = marketingMetadata(
	"/",
	"invoices.ph · One of the first 10 BIR-accredited e-invoicing providers"
)

export default function Home() {
	return <MarketingHome />
}
