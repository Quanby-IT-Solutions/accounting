import { expect, test } from "@playwright/test"

import {
	LOOSELEAF_BOOK_DEFINITIONS,
	projectLooseleafDocument,
} from "../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection"
import { looseleafSourceDocuments } from "../../../packages/db/src/schema"

test("projects the workbook VAT amounts without changing the gross source amount", () => {
	const projection = projectLooseleafDocument({
		documentType: "sale",
		taxTreatment: "vatable",
		grossAmount: "1000.00",
		vatRate: "0.12",
	})

	expect(projection).toEqual({
		vatExclusiveAmount: "892.86",
		vatAmount: "107.14",
		vatableAmount: "1000.00",
		taxExemptAmount: "0.00",
		zeroRatedAmount: "0.00",
	})
})

test("maps every looseleaf journal to the exact workbook column order", () => {
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["sales-book-journal"].columns.map(column => column.label)
	).toEqual([
		"Date",
		"TIN",
		"Customer Name",
		"Customer Address",
		"Invoice No.",
		"Reference No.",
		"Vatable Sales",
		"Tax Exempt Sales",
		"Zero Rated Sales",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["cash-receipts-journal"].columns.map(column => column.label)
	).toEqual([
		"Date",
		"TIN",
		"Customer Name",
		"Customer Address",
		"Invoice No.",
		"Reference No.",
		"Description",
		"VAT Exclusive Sales",
		"VAT Amount (Output VAT)",
		"Vatable Sales",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["purchases-book-journal"].columns.map(column => column.label)
	).toEqual([
		"Date",
		"TIN",
		"Vendor Name",
		"Vendor Address",
		"Reference No.",
		"Description",
		"Vatable Purchases",
		"VAT Exempt Purchases",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["cash-disbursements-journal"].columns.map(column => column.label)
	).toEqual([
		"Date",
		"TIN",
		"Vendor Name",
		"Vendor Address",
		"Reference No.",
		"Description",
		"VAT Exclusive Purchase",
		"VAT Amount (Input VAT)",
		"Gross Purchases",
	])
})

test("exposes the persistent source-document schema used by every looseleaf journal", () => {
	expect(Object.keys(looseleafSourceDocuments)).toEqual(
		expect.arrayContaining([
			"id",
			"companyId",
			"documentType",
			"documentDate",
			"partyTin",
			"partyName",
			"partyAddress",
			"invoiceNo",
			"referenceNo",
			"description",
			"taxTreatment",
			"grossAmount",
			"vatRate",
			"createdById",
			"createdAt",
			"updatedAt",
		])
	)
})
