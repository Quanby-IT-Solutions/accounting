import { BuyerInvoiceSkeleton } from "./buyer-invoice-skeleton"

export default function Loading() {
	return (
		<main className="mx-auto max-w-4xl space-y-4 p-4">
			<h1 className="text-xl font-semibold">Your invoice</h1>
			<BuyerInvoiceSkeleton />
		</main>
	)
}
