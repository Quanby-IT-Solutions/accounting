export const STATUTORY_SALES_BOOKS = [
	{
		slug: "senior-citizen",
		book: "senior_citizen",
		title: "Senior Citizen Sales Book",
		idLabel: "OSCA ID no.",
		description:
			"Posted Senior Citizen sales with the OSCA ID, VAT-exempt sales, and the 20% or 5% BNPC discount.",
	},
	{
		slug: "pwd",
		book: "pwd",
		title: "PWD Sales Book",
		idLabel: "PWD ID no.",
		description:
			"Posted PWD sales with the PWD ID, VAT-exempt sales, and the 20% or 5% BNPC discount.",
	},
	{
		slug: "national-athletes",
		book: "national_athlete_coach",
		title: "National Athletes and Coaches Sales Book",
		idLabel: "PSC ID no.",
		description: "Posted NAAC sales with the PSC ID and the 20% discount.",
	},
	{
		slug: "solo-parent",
		book: "solo_parent",
		title: "Solo Parent Sales Book",
		idLabel: "Solo Parent ID no.",
		description: "Posted Solo Parent sales with the Solo Parent ID and the 10% discount.",
	},
	{
		slug: "mov",
		book: "mov",
		title: "MOV Sales Book",
		idLabel: "MOV ID no.",
		description:
			"Posted Medal of Valor awardee and dependent sales with the MOV ID and the 20% discount.",
	},
] as const

export type StatutorySalesBookSlug = (typeof STATUTORY_SALES_BOOKS)[number]["slug"]
export type StatutorySalesBookKey = (typeof STATUTORY_SALES_BOOKS)[number]["book"]

export function statutorySalesBookBySlug(slug: string) {
	return STATUTORY_SALES_BOOKS.find(book => book.slug === slug) ?? null
}
