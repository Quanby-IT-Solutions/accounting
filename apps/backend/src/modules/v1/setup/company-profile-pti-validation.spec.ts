import { validateCompanyProfileDraft } from "./company-profile-validation"

describe("PTI validation messages", () => {
	const draft = {
		legalName: "Company Example",
		tradeName: "Company Example",
		tin: "123-456-789-00000",
		branchCode: "00000",
		registeringOffice: "Head office",
		businessAddress: "Example Street",
		zipCode: "4500",
		registeredEmail: "finance@example.test",
		registeredPhone: "09170000000",
		issuingScope: "Goods and Services",
		businessTaxRegime: "vat",
		vatTaxpayerClassification: "small",
	}

	it("names the PTI number when its date is supplied without a number", () => {
		expect(() =>
			validateCompanyProfileDraft({ ...draft, eInvoicePermitIssuedAt: "2026-01-01" })
		).toThrow("Enter the PTI No. for its dates, or leave the dates blank.")
	})
})
