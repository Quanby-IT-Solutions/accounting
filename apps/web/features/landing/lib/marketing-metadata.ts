import type { Metadata } from "next"

const defaultDescription =
	"One of the first 10 BIR-accredited e-invoicing providers in the Philippines. Free onboarding to get your business ready for BIR e-invoicing before December 31, 2026."

export function marketingMetadata(
	path: string,
	title: string,
	description = defaultDescription
): Metadata {
	const url = new URL(path, "https://invoices.ph").toString()

	return {
		title,
		description,
		alternates: { canonical: url },
		openGraph: {
			title,
			description,
			url,
			siteName: "invoices.ph",
			type: "website",
			locale: "en_PH",
		},
		twitter: { card: "summary", title, description },
	}
}
