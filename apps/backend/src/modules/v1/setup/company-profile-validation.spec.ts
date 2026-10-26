import { BadRequestException } from "@nestjs/common"

import { validateCompanyProfileDraft } from "./company-profile-validation"

function validDraft(): Record<string, unknown> {
	return {
		legalName: "Client Registered Corporation",
		tradeName: "Client Trading",
		tin: "123-456-789-000",
		branchCode: "00000",
		rdoCode: "RDO 043 - Pasig",
		birCertificateOfRegistrationNo: "CLIENT-COR-1",
		ptuAccreditationNo: "CLIENT-PTU-1",
		businessAddress: "Client registered address",
		zipCode: "1605",
		registeredEmail: "finance@client.example",
		registeredPhone: "+63 917 123 4567",
		issuingScope: "Goods and Services",
		dtiPsicDescriptor: "Client registered business activity",
		businessTaxRegime: "VAT registered",
		vatTaxpayerClassification: "small",
		taxRelief: "no",
	}
}

describe("explicit Company Profile save validation", () => {
	it("accepts real editable company fields without provider metadata or generated defaults", () => {
		const draft = Object.freeze(validDraft())
		const before = JSON.stringify(draft)
		expect(() => validateCompanyProfileDraft(draft)).not.toThrow()
		expect(JSON.stringify(draft)).toBe(before)
		expect(draft).not.toHaveProperty("softwareName")
		expect(draft).not.toHaveProperty("posSupplierTin")
		expect(draft).not.toHaveProperty("defaultGoodsInvoiceTitle")
	})

	it.each([null, undefined, [], "company", 42, true, {}])(
		"rejects missing company input %p",
		value => {
			expect(() => validateCompanyProfileDraft(value)).toThrow(BadRequestException)
		}
	)

	it.each([
		["legalName", "Registered Name"],
		["tradeName", "Trade Name"],
		["tin", "TIN"],
		["branchCode", "Branch Code"],
		["rdoCode", "RDO Code"],
		["birCertificateOfRegistrationNo", "BIR COR No."],
		["ptuAccreditationNo", "PTU / Accreditation No."],
		["businessAddress", "Registered Address"],
		["zipCode", "ZIP Code"],
		["registeredEmail", "Registered Email"],
		["registeredPhone", "Registered Phone"],
		["issuingScope", "Issuing Scope"],
		["dtiPsicDescriptor", "DTI/PSIC Business Descriptor"],
	])("requires the user-entered %s", (key, label) => {
		for (const value of [undefined, "", "   ", 123, false, {}]) {
			const draft = { ...validDraft(), [key]: value }
			expect(() => validateCompanyProfileDraft(draft)).toThrow(`${label} is required.`)
		}
	})

	it.each(["123-456-789", "123-456-789-000"])("accepts the supported TIN format %s", tin => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), tin })).not.toThrow()
	})
	it.each([
		"PENDING:123",
		"123456789",
		"123-456",
		"123-456-789-00",
		"123-456-789-0000",
		"abc-def-ghi",
	])("rejects malformed or internal TIN %s", tin => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), tin })).toThrow("TIN must be")
	})
	it.each([
		"missing-domain",
		"user@",
		"@client.example",
		"user@client",
		"two users@client.example",
		"two@@client.example",
	])("rejects invalid registered email %s", registeredEmail => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), registeredEmail })).toThrow(
			"valid Registered Email"
		)
	})
	it.each(["VAT registered", "VAT", "vat_registered", "Non-VAT", "non_vat", "non vat"])(
		"accepts frontend and stored tax regime %s",
		businessTaxRegime => {
			expect(() =>
				validateCompanyProfileDraft({ ...validDraft(), businessTaxRegime })
			).not.toThrow()
		}
	)
	it.each([undefined, "", "Unconfigured", "unknown", 1])(
		"requires an explicit VAT/non-VAT choice %p",
		businessTaxRegime => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), businessTaxRegime })).toThrow(
				"Choose VAT registered or Non-VAT"
			)
		}
	)
	it.each(["micro", "small", "medium", "large"])(
		"accepts taxpayer size %s",
		vatTaxpayerClassification => {
			expect(() =>
				validateCompanyProfileDraft({ ...validDraft(), vatTaxpayerClassification })
			).not.toThrow()
		}
	)
	it.each([undefined, "", "enterprise", 1])(
		"does not invent a missing classification %p",
		vatTaxpayerClassification => {
			expect(() =>
				validateCompanyProfileDraft({ ...validDraft(), vatTaxpayerClassification })
			).toThrow("Taxpayer Size Classification")
		}
	)
	it.each([
		"Goods",
		"Service",
		"Goods and Services",
		"goods_only",
		"services_only",
		"goods_and_services",
	])("accepts frontend and stored issuing scope %s", issuingScope => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), issuingScope })).not.toThrow()
	})
	it("rejects an unknown issuing scope instead of assigning a default", () => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), issuingScope: "other" })).toThrow(
			"Choose Goods, Service, or Goods and Services"
		)
	})
	it.each([undefined, "", "unknown", false, true])(
		"requires an explicit tax-relief choice %p",
		taxRelief => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), taxRelief })).toThrow(
				"Choose Yes or No"
			)
		}
	)
	it("requires legal-basis details when relief is selected and preserves provided details", () => {
		for (const taxReliefDetails of [undefined, "", "  ", 42]) {
			expect(() =>
				validateCompanyProfileDraft({ ...validDraft(), taxRelief: "yes", taxReliefDetails })
			).toThrow("Tax Relief Details / Legal Basis is required")
		}
		const draft = Object.freeze({
			...validDraft(),
			taxRelief: "Yes",
			taxReliefDetails: "Client supplied relief basis",
		})
		expect(() => validateCompanyProfileDraft(draft)).not.toThrow()
		expect(draft.taxReliefDetails).toBe("Client supplied relief basis")
	})
	it("trims validation input without changing values supplied by the client", () => {
		const draft = Object.freeze(
			Object.fromEntries(
				Object.entries(validDraft()).map(([key, value]) => [key, `  ${String(value)}  `])
			)
		)
		expect(() => validateCompanyProfileDraft(draft)).not.toThrow()
		expect(draft.legalName).toBe("  Client Registered Corporation  ")
	})
})
