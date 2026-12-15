import { accountingSourceHref } from "./accounting-audit.rules"

describe("accounting audit source links", () => {
	it.each([
		["sales-invoice", "42", "/accounting/sales-invoice"],
		["payments", "9", "/accounting/payments"],
		["accounts_payable", "11", "/accounting/accounts-payable"],
		["trial_balance", "4", "/accounting/trial-balance"],
		["bir_forms", "2550Q", "/accounting/bir-forms/2550q"],
	])("maps %s to its exact accounting module", (module, entityId, expected) => {
		expect(accountingSourceHref(module, entityId)).toBe(expected)
	})
})
