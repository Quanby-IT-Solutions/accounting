import { createElement } from "react"
import { test } from "node:test"
import { expect } from "@playwright/test"
import { renderToStaticMarkup } from "react-dom/server"

import { PostedAccountCell } from "./posted-account-cell"

const account = (accountCode: string, debitAmount: string, creditAmount: string) => ({
	accountId: 901,
	accountCode,
	accountName: `Company ${accountCode}`,
	debitAmount,
	creditAmount,
})

for (const kind of [
	"sales-book-journal",
	"cash-receipts-journal",
	"purchases-book-journal",
	"cash-disbursements-journal",
]) {
	test(`${kind}: shared account cells show actual multiple accounts on the correct sides`, () => {
		const accounts = [
			account("CUSTOM-CASH", "112.00", "0.00"),
			account("CUSTOM-REVENUE", "0.00", "100.00"),
			account("CUSTOM-VAT", "0.00", "12.00"),
		]
		const debit = renderToStaticMarkup(
			createElement(PostedAccountCell, { accounts, side: "debit" })
		)
		const credit = renderToStaticMarkup(
			createElement(PostedAccountCell, { accounts, side: "credit" })
		)
		expect(debit).toContain("Debit chart-of-accounts postings")
		expect(debit).toContain("CUSTOM-CASH")
		expect(debit).toContain("Company CUSTOM-CASH")
		expect(debit).toContain("112.00")
		expect(debit).not.toContain("CUSTOM-REVENUE")
		expect(credit).toContain("Credit chart-of-accounts postings")
		expect(credit).toContain("CUSTOM-REVENUE")
		expect(credit).toContain("CUSTOM-VAT")
		expect(credit).not.toContain("CUSTOM-CASH")
	})

	test(`${kind}: unlinked rows do not infer accounts`, () => {
		for (const side of ["debit", "credit"] as const) {
			const html = renderToStaticMarkup(createElement(PostedAccountCell, { accounts: [], side }))
			expect(html).toContain("No linked account")
			expect(html).not.toContain("1010")
		}
	})
}

test("retains all ledger lines with compact native expansion after two accounts", () => {
	const html = renderToStaticMarkup(
		createElement(PostedAccountCell, {
			accounts: [
				account("ONE", "10", "0"),
				account("TWO", "20", "0"),
				account("THREE", "30", "0"),
				account("FOUR", "40", "0"),
			],
			side: "debit",
		})
	)
	expect(html).toContain("<details")
	expect(html).toContain("Show 2 more")
	for (const code of ["ONE", "TWO", "THREE", "FOUR"]) expect(html).toContain(code)
})

test("preserves signed reversal amounts and does not substitute missing COA names", () => {
	const html = renderToStaticMarkup(
		createElement(PostedAccountCell, {
			accounts: [
				{ ...account("RECORDED-CODE", "-25.00", "0"), accountId: null, accountName: null },
			],
			side: "debit",
		})
	)
	expect(html).toContain("RECORDED-CODE")
	expect(html).toContain("COA account unavailable")
	expect(html).toContain("25.00")
	expect(html).not.toContain("No linked account")
})
