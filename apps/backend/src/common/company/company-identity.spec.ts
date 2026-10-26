import { publicCompanyTin } from "./company-identity"

describe("public company identity", () => {
	it.each(["PENDING:company-id", "pending:company-id", "TMP-company-id", " tmp-company-id "])(
		"keeps internal draft TIN %s out of public responses",
		tin => expect(publicCompanyTin(tin)).toBe("")
	)
	it.each([null, undefined, "", "   "])("keeps an absent TIN blank", tin => {
		expect(publicCompanyTin(tin)).toBe("")
	})
	it("preserves the company's registered TIN", () => {
		expect(publicCompanyTin(" 815-234-567-890 ")).toBe("815-234-567-890")
	})
})
