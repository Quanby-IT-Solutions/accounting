import { BadRequestException } from "@nestjs/common"

import { validateCompanyProfileDraft } from "./company-profile-validation"

function validDraft(): Record<string, unknown> {
	return {
		legalName: "Client Registered Corporation",
		tradeName: "Client Trading",
		tin: "123-456-789-00000",
		branchCode: "00000",
		tinIssuanceDate: "2020-01-15",
		registeringOffice: "Head office",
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
		["legalName", "Name of Taxpayer"],
		["tradeName", "Trade Name"],
		["tin", "TIN"],
		["branchCode", "Branch Code"],
		["registeringOffice", "Registering Office"],
		["businessAddress", "Registered Address"],
		["zipCode", "ZIP Code"],
		["registeredEmail", "Registered Email"],
		["registeredPhone", "Registered Phone"],
		["issuingScope", "Issuing Scope"],
	])("requires the user-entered %s", (key, label) => {
		for (const value of [undefined, "", "   ", 123, false, {}]) {
			const draft = { ...validDraft(), [key]: value }
			expect(() => validateCompanyProfileDraft(draft)).toThrow(`${label} is required.`)
		}
	})

	it.each(["123-456-789-00000", "248-732-649-01234", "123-456-789-12345"])(
		"accepts the supported TIN format %s",
		tin => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), tin })).not.toThrow()
		}
	)
	it.each([
		"PENDING:123",
		"123456789",
		"123-456",
		"123-456-789",
		"123-456-789-00",
		"123-456-789-000",
		"123-456-789-0000",
		"123-456-789-000000",
		"123-456-789-0000a",
		"abc-def-ghi",
	])("rejects malformed or internal TIN %s", tin => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), tin })).toThrow("TIN must be")
	})
	it.each(["2024-02-29", "2020-01-15"])(
		"accepts an actual TIN issuance date %s",
		tinIssuanceDate => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), tinIssuanceDate })).not.toThrow()
		}
	)
	it.each(["2023-02-29", "2020-13-01", "2020-04-31", "15/01/2020", "invalid"])(
		"rejects an invalid TIN issuance date %s",
		tinIssuanceDate => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), tinIssuanceDate })).toThrow(
				"valid TIN Issuance Date"
			)
		}
	)
	it.each(["Head office", "head_office", "Branch", "branch"])(
		"accepts registering office %s",
		registeringOffice => {
			expect(() =>
				validateCompanyProfileDraft({ ...validDraft(), registeringOffice })
			).not.toThrow()
		}
	)
	it.each(["Main", "Other", "Regional office"])(
		"rejects an unsupported registering office %s",
		registeringOffice => {
			expect(() => validateCompanyProfileDraft({ ...validDraft(), registeringOffice })).toThrow(
				"Choose Head office or Branch"
			)
		}
	)
	it.each(["000", "000000", "00a00"])("rejects an invalid branch code %s", branchCode => {
		expect(() => validateCompanyProfileDraft({ ...validDraft(), branchCode })).toThrow(
			"exactly five digits"
		)
	})
	it("allows the certificate fields without requiring separate COR, RDO or PTU numbers", () => {
		const draft = validDraft()
		expect(draft).not.toHaveProperty("rdoCode")
		expect(draft).not.toHaveProperty("birCertificateOfRegistrationNo")
		expect(draft).not.toHaveProperty("ptuAccreditationNo")
		expect(() => validateCompanyProfileDraft(draft)).not.toThrow()
	})
	it("saves the required profile without any optional COR tax-reference facts", () => {
		const draft = validDraft()
		delete draft.dtiPsicDescriptor
		expect(() => validateCompanyProfileDraft(draft)).not.toThrow()
		for (const key of [
			"taxpayerType",
			"psicCode",
			"businessRegistrationCategory",
			"businessRegistrationDate",
			"registeredTaxTypes",
		])
			expect(draft).not.toHaveProperty(key)
	})
	it("allows partial registered-tax reference rows without inventing missing facts", () => {
		expect(() =>
			validateCompanyProfileDraft({
				...validDraft(),
				dtiPsicDescriptor: "",
				registeredTaxTypes: JSON.stringify([
					{ id: "partial-row", taxType: "Client tax type" },
					{ id: "empty-row" },
				]),
			})
		).not.toThrow()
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
	// Owner, 2026-12-18: tax relief is no longer asked; a blank answer is "no".
	it.each(["unknown", false, true])(
		"refuses a tax-relief value other than Yes or No %p",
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
