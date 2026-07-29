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
		"DATE",
		"TIN",
		"CUSTOMER NAME",
		"CUSTOMER ADDRESS",
		"INVOICE NO.",
		"REFERENCE NO",
		"VATABLE SALES",
		"TAX EXEMPT SALES",
		"ZERO RATED SALES",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["cash-receipts-journal"].columns.map(column => column.label)
	).toEqual([
		"DATE",
		"TIN",
		"CUSTOMER NAME",
		"CUSTOMER ADDRESS",
		"INVOICE NO.",
		"REFERENCE NO.",
		"DESCRIPTION",
		"VAT EXCLUSIVE SALES",
		"VAT AMOUNT (OUTPUT VAT)",
		"VATABLE SALES",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["purchases-book-journal"].columns.map(column => column.label)
	).toEqual([
		"DATE",
		"TIN",
		"VENDOR NAME",
		"VENDOR ADDRESS",
		"REFERENCE NO.",
		"DESCRIPTION",
		"VATABLE PURCHASES",
		"VAT EXEMPT PURCHASES",
	])
	expect(
		LOOSELEAF_BOOK_DEFINITIONS["cash-disbursements-journal"].columns.map(column => column.label)
	).toEqual([
		"DATE",
		"TIN",
		"VENDOR NAME",
		"VENDOR ADDRESS",
		"REFERENCE NO.",
		"DESCRIPTION",
		"VAT EXCLUSIVE PURCHASE",
		"VAT AMOUNT (INPUT VAT)",
		"GROSS PURCHASES",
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
