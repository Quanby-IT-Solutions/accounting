/**
 * FND-5. The guide §6 golden cases (docs/mobile-app-implementation-handoff.md
 * §6), as synthetic inputs. Each case runs through the real backend API in
 * calculation-fixtures.mjs; the expected values are whatever the server
 * answers. Tax treatments are named by the seed's codes (VAT12, VATEX, ZERO
 * for the VAT seller North; NONVAT, VATEX for the Non-VAT seller South), never
 * by database ID. Names, IDs and addresses are synthetic (guide §10).
 */

/** Every guide §6 category, in the guide's order. */
export const CATEGORIES = [
	{ id: "vat_inclusive", label: "VAT-inclusive lines" },
	{ id: "vat_exclusive", label: "VAT-exclusive lines" },
	{ id: "vat_exempt_zero_rated", label: "VAT-exempt and zero-rated lines" },
	{ id: "non_vat_split", label: "Non-VAT SSPT/exempt splits" },
	{ id: "mixed_treatment", label: "Mixed treatment" },
	{ id: "ordinary_discounts", label: "Ordinary discounts" },
	{ id: "statutory_benefits", label: "Verified statutory benefits" },
	{ id: "cwt", label: "Creditable withholding tax (CWT)" },
	{
		id: "partial_collections",
		label: "Partial collections",
		// No collection endpoint is mounted yet (PaymentsModule has no
		// controller). COL-1 mounts payments.create once product approves the
		// collection scope (PRD D1) and must add the partial-payment cases.
		pending: { owner: "COL-1", gate: "PRD D1", reason: "No collection endpoint is mounted yet." },
	},
	{ id: "returns_price_credits", label: "Returns and price credits" },
	{ id: "refund_settlements", label: "Refund settlements" },
	{ id: "zero_rounding_edges", label: "Zero and rounding edges" },
	{ id: "rejected_legacy_facts", label: "Rejected ambiguous legacy facts" },
]

const line = (description, quantity, unitPrice, tax, extra = {}) => ({
	description,
	quantity,
	unitPrice,
	tax,
	...extra,
})

const senior = {
	beneficiaryIdType: "senior_citizen",
	beneficiaryIdNo: "SC-SYNTHETIC-0001",
	discountBeneficiaryName: "Synthetic Senior Buyer",
	discountBeneficiaryAddress: "1 Synthetic Street, Legazpi City",
	statutoryBenefitVerification: {
		identityVerified: true,
		personalUseVerified: true,
		evidenceReference: "Synthetic fixture: ID sighted",
		scPwd20DocumentsVerified: true,
	},
}
const pwd = { ...senior, beneficiaryIdType: "pwd", beneficiaryIdNo: "PWD-SYNTHETIC-0001" }

const historical = {
	recordOrigin: "historical",
	originalInvoiceNo: "SYN-H-0001",
	sourceCustomerName: "Synthetic Legacy Buyer",
	evidenceType: "original_invoice",
	sourceReference: "Synthetic scan, page 1",
	historicalSellerVatRegistrationType: "vat",
	historicalFactsConfirmed: true,
	historicalReceivableConfirmed: true,
}
const historicalLine = (unitPrice, recordedVatAmount) => ({
	description: "Synthetic legacy line",
	quantity: "1",
	unitPrice,
	historicalTaxType: "vatable",
	recordedVatAmount,
})

/**
 * kind:
 *   invoice  - POST salesInvoices.create (cash posts at once; credit stays open)
 *   credit   - an invoice, then a credit memo requested, approved and posted
 *   refund   - an invoice, a posted credit memo, then a refund requested and posted
 * A case with `error: true` must be refused by the server; its expected
 * output is the status and the server's message.
 */
export const CASES = [
	// VAT-inclusive
	{
		id: "vat-inclusive-single",
		category: "vat_inclusive",
		title: "One VAT-inclusive line at 12%",
		seller: "vat",
		invoice: { lines: [line("Synthetic service", "1", "1120.00", "VAT12")] },
	},
	{
		id: "vat-inclusive-quantity",
		category: "vat_inclusive",
		title: "Quantity times an odd VAT-inclusive price",
		seller: "vat",
		invoice: { lines: [line("Synthetic item", "3", "199.99", "VAT12")] },
	},
	// VAT-exclusive
	{
		id: "vat-exclusive-single",
		category: "vat_exclusive",
		title: "One VAT-exclusive line: VAT added on top",
		seller: "vat",
		invoice: {
			lines: [line("Synthetic service", "1", "1000.00", "VAT12", { vatInclusive: false })],
		},
	},
	{
		id: "vat-exclusive-fractional",
		category: "vat_exclusive",
		title: "Fractional quantity, VAT-exclusive",
		seller: "vat",
		invoice: {
			lines: [line("Synthetic hours", "2.5", "333.33", "VAT12", { vatInclusive: false })],
		},
	},
	// VAT-exempt and zero-rated
	{
		id: "vat-exempt-only",
		category: "vat_exempt_zero_rated",
		title: "A VAT-exempt line from a VAT seller",
		seller: "vat",
		invoice: { lines: [line("Synthetic exempt item", "1", "500.00", "VATEX")] },
	},
	{
		id: "zero-rated-only",
		category: "vat_exempt_zero_rated",
		title: "A zero-rated line",
		seller: "vat",
		invoice: { lines: [line("Synthetic export service", "2", "150.00", "ZERO")] },
	},
	// Non-VAT seller
	{
		id: "non-vat-sspt-only",
		category: "non_vat_split",
		title: "Non-VAT seller, percentage-tax (SSPT) sale only",
		seller: "non_vat",
		invoice: { lines: [line("Synthetic service", "1", "1000.00", "NONVAT")] },
	},
	{
		id: "non-vat-sspt-exempt-split",
		category: "non_vat_split",
		title: "Non-VAT seller, SSPT and exempt sales on one invoice",
		seller: "non_vat",
		invoice: {
			lines: [
				line("Synthetic service", "1", "1000.00", "NONVAT"),
				line("Synthetic exempt item", "1", "250.00", "VATEX"),
			],
		},
	},
	// Mixed
	{
		id: "mixed-vat-exempt-zero",
		category: "mixed_treatment",
		title: "VATable, exempt and zero-rated lines together",
		seller: "vat",
		invoice: {
			lines: [
				line("Synthetic vatable item", "1", "1120.00", "VAT12"),
				line("Synthetic exempt item", "1", "500.00", "VATEX"),
				line("Synthetic zero-rated item", "1", "300.00", "ZERO"),
			],
		},
	},
	{
		id: "mixed-inclusive-exclusive",
		category: "mixed_treatment",
		title: "A VAT-inclusive and a VAT-exclusive line together",
		seller: "vat",
		invoice: {
			lines: [
				line("Synthetic inclusive item", "1", "1120.00", "VAT12"),
				line("Synthetic exclusive item", "1", "1000.00", "VAT12", { vatInclusive: false }),
			],
		},
	},
	// Ordinary discounts
	{
		id: "discount-vat-inclusive",
		category: "ordinary_discounts",
		title: "An ordinary discount on a VAT-inclusive line",
		seller: "vat",
		invoice: {
			lines: [line("Synthetic item", "1", "1120.00", "VAT12", { discountAmount: "112.00" })],
		},
	},
	{
		id: "discount-exempt",
		category: "ordinary_discounts",
		title: "An ordinary discount on an exempt line",
		seller: "vat",
		invoice: {
			lines: [line("Synthetic exempt item", "1", "500.00", "VATEX", { discountAmount: "50.00" })],
		},
	},
	{
		id: "discount-exceeds-gross",
		category: "ordinary_discounts",
		title: "A discount larger than the line is refused",
		seller: "vat",
		error: true,
		invoice: {
			lines: [line("Synthetic item", "1", "100.00", "VAT12", { discountAmount: "150.00" })],
		},
	},
	// Statutory benefits (the item carries a reviewed sc_pwd_20 classification)
	{
		id: "senior-citizen-meal",
		category: "statutory_benefits",
		title: "Senior citizen 20% on a classified VAT-inclusive item: VAT exempt, then 20% off",
		seller: "vat",
		invoice: {
			header: senior,
			lines: [line("Synthetic meal", "1", "1120.00", "VAT12", { product: "sc_pwd_20" })],
		},
	},
	{
		id: "pwd-two-units",
		category: "statutory_benefits",
		title: "PWD 20% on two units of a classified item",
		seller: "vat",
		invoice: {
			header: pwd,
			lines: [line("Synthetic medicine", "2", "280.00", "VAT12", { product: "sc_pwd_20" })],
		},
	},
	{
		id: "senior-citizen-unclassified-item",
		category: "statutory_benefits",
		title: "A verified senior citizen buying an unclassified item gets no benefit",
		seller: "vat",
		invoice: {
			header: senior,
			lines: [line("Synthetic unclassified item", "1", "1120.00", "VAT12")],
		},
	},
	{
		id: "senior-citizen-missing-address",
		category: "statutory_benefits",
		title: "A benefit without the beneficiary's address is refused",
		seller: "vat",
		error: true,
		invoice: {
			header: { ...senior, discountBeneficiaryAddress: undefined },
			lines: [line("Synthetic meal", "1", "1120.00", "VAT12", { product: "sc_pwd_20" })],
		},
	},
	// CWT
	{
		id: "cwt-vat-service",
		category: "cwt",
		title: "CWT withheld by the buyer reduces the amount due",
		seller: "vat",
		invoice: {
			header: { withholdingTax: "10.00" },
			lines: [line("Synthetic service", "1", "1120.00", "VAT12")],
		},
	},
	{
		id: "cwt-exceeds-net-of-vat",
		category: "cwt",
		title: "CWT above the amount net of VAT is refused",
		seller: "vat",
		error: true,
		invoice: {
			header: { withholdingTax: "1050.00" },
			lines: [line("Synthetic service", "1", "1120.00", "VAT12")],
		},
	},
	// Partial collections (pending COL-1): today's server state before any collection
	{
		id: "credit-sale-before-collection",
		category: "partial_collections",
		title: "A credit (charge) sale before any collection: the whole amount is due",
		seller: "vat",
		invoice: {
			header: { salesType: "credit", dueDate: "2026-12-31" },
			lines: [line("Synthetic item on account", "2", "560.00", "VAT12")],
		},
	},
	// Returns and price credits
	{
		id: "quantity-return",
		category: "returns_price_credits",
		title: "Return one of two units: proportional VAT is reversed",
		seller: "vat",
		kind: "credit",
		invoice: { lines: [line("Synthetic item", "2", "560.00", "VAT12")] },
		credit: { memoKind: "quantity_return", quantityReturned: 1, returnAmount: 560, restock: false },
	},
	{
		id: "price-reduction",
		category: "returns_price_credits",
		title: "A price credit with no goods returned",
		seller: "vat",
		kind: "credit",
		invoice: { lines: [line("Synthetic item", "2", "560.00", "VAT12")] },
		credit: { memoKind: "price_reduction", quantityReturned: 0, returnAmount: 112 },
	},
	{
		id: "credit-exceeds-line",
		category: "returns_price_credits",
		title: "A credit above what remains on the line is refused",
		seller: "vat",
		kind: "credit",
		error: true,
		invoice: { lines: [line("Synthetic item", "2", "560.00", "VAT12")] },
		credit: { memoKind: "price_reduction", quantityReturned: 0, returnAmount: 2000 },
	},
	// Refund settlements
	{
		id: "refund-after-price-credit",
		category: "refund_settlements",
		title: "Cash refund of a posted price credit on a paid invoice",
		seller: "vat",
		kind: "refund",
		invoice: { lines: [line("Synthetic item", "2", "560.00", "VAT12")] },
		credit: { memoKind: "price_reduction", quantityReturned: 0, returnAmount: 112 },
		refund: { refundMethod: "cash", refundAmount: 112 },
	},
	{
		id: "refund-above-credit",
		category: "refund_settlements",
		title: "A refund above the credit memo is refused",
		seller: "vat",
		kind: "refund",
		error: true,
		invoice: { lines: [line("Synthetic item", "2", "560.00", "VAT12")] },
		credit: { memoKind: "price_reduction", quantityReturned: 0, returnAmount: 112 },
		refund: { refundMethod: "cash", refundAmount: 500 },
	},
	// Zero and rounding
	{
		id: "rounding-half-up",
		category: "zero_rounding_edges",
		title: "Half-up rounding once per line",
		seller: "vat",
		invoice: {
			lines: [
				line("Synthetic small item", "3", "0.35", "VAT12"),
				line("Synthetic part", "0.3333", "10.00", "VAT12"),
			],
		},
	},
	{
		id: "one-centavo",
		category: "zero_rounding_edges",
		title: "The smallest VAT-inclusive amount, beside a normal line",
		seller: "vat",
		invoice: {
			lines: [
				line("Synthetic item", "1", "1120.00", "VAT12"),
				line("Synthetic centavo item", "1", "0.01", "VAT12"),
			],
		},
	},
	{
		id: "zero-price-line",
		category: "zero_rounding_edges",
		title: "A free line beside a priced one",
		seller: "vat",
		invoice: {
			lines: [
				line("Synthetic item", "1", "1120.00", "VAT12"),
				line("Synthetic free sample", "1", "0.00", "VAT12"),
			],
		},
	},
	{
		id: "all-zero-refused",
		category: "zero_rounding_edges",
		title: "An invoice with nothing to post is refused",
		seller: "vat",
		error: true,
		invoice: { lines: [line("Synthetic free sample", "1", "0.00", "VAT12")] },
	},
	// Rejected ambiguous legacy facts (historical capture)
	{
		id: "legacy-missing-evidence",
		category: "rejected_legacy_facts",
		title: "A historical record without evidence or a source reference",
		seller: "vat",
		error: true,
		invoice: {
			header: { ...historical, evidenceType: undefined, sourceReference: undefined },
			lines: [historicalLine("1120.00", "120.00")],
		},
	},
	{
		id: "legacy-missing-buyer",
		category: "rejected_legacy_facts",
		title: "A historical record without the verified source buyer",
		seller: "vat",
		error: true,
		invoice: {
			header: { ...historical, sourceCustomerName: undefined },
			lines: [historicalLine("1120.00", "120.00")],
		},
	},
	{
		id: "legacy-non-vat-with-vat",
		category: "rejected_legacy_facts",
		title: "A historical NON-VAT invoice that claims VAT",
		seller: "vat",
		error: true,
		invoice: {
			header: { ...historical, historicalSellerVatRegistrationType: "non_vat" },
			lines: [historicalLine("1120.00", "120.00")],
		},
	},
	{
		id: "legacy-precision-loss",
		category: "rejected_legacy_facts",
		title: "A historical price that would need rounding",
		seller: "vat",
		error: true,
		invoice: { header: historical, lines: [historicalLine("1120.005", "120.00")] },
	},
	{
		id: "legacy-vat-exceeds-line",
		category: "rejected_legacy_facts",
		title: "Recorded VAT larger than the line",
		seller: "vat",
		error: true,
		invoice: { header: historical, lines: [historicalLine("100.00", "150.00")] },
	},
]
