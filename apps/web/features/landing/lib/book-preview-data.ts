import type { LooseleafBookPayload } from "@/features/looseleaf-books/api/use-looseleaf-books"

/** Static demonstration records for development-only product screenshots. */
export function bookPreviewData(purchases: boolean): LooseleafBookPayload {
	return {
		company: {
			id: "landing-demo",
			legalName: "Demonstration company",
			tin: "000-000-000-000",
			businessAddress: "Legazpi City, Albay",
		},
		records: [
			{
				name: purchases ? "Sample Office Supply Co." : "Sample Retail Company",
				amount: 11200,
				description: purchases ? "Office supplies" : "Professional services",
			},
			{
				name: purchases ? "Sample Distribution Co." : "Sample Services Company",
				amount: 5600,
				description: purchases ? "Packaging materials" : "Monthly service fee",
			},
			{
				name: purchases ? "Sample Equipment Co." : "Sample Trading Company",
				amount: 22400,
				description: purchases ? "Computer equipment" : "Goods and services",
			},
		].map<LooseleafBookPayload["records"][number]>((row, index) => ({
			id: index + 1,
			companyId: "landing-demo",
			branchId: null,
			documentType: purchases ? "purchase" : "sale",
			journalKind: purchases ? "purchases_book" : "sales_book",
			documentDate: `2026-11-0${index + 1}`,
			partyTin: "000-000-000-000",
			partyName: row.name,
			partyAddress: "Legazpi City, Albay",
			invoiceNo: `${purchases ? "PI" : "SI"}-2026-000${index + 1}`,
			referenceNo: `${purchases ? "PUR" : "SALE"}-2026-000${index + 1}`,
			sourceModule: purchases ? "accounts-payable" : "sales-invoice",
			sourceRecordId: String(index + 1),
			postingStatus: "posted",
			canonicalJournalEntryId: index + 1,
			postedAccounts: [],
			reversalOfId: null,
			description: row.description,
			taxTreatment: "vatable",
			grossAmount: row.amount.toFixed(2),
			vatRate: "0.12",
			vatExclusiveAmount: (row.amount / 1.12).toFixed(2),
			vatAmount: (row.amount - row.amount / 1.12).toFixed(2),
			vatableAmount: (row.amount / 1.12).toFixed(2),
			taxExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			createdById: null,
			createdAt: "2026-11-01T00:00:00.000Z",
			updatedAt: "2026-11-01T00:00:00.000Z",
		})),
	}
}
