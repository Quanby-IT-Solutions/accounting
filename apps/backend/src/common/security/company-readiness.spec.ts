import { getCompanyReadinessIssues } from "@repo/contracts/company-readiness"

import { assertLiveCompanyProfile } from "./company-readiness"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({ companies: {} }))

const valid = {
	status: "active",
	tin: "123-456-789-000",
	businessAddress: "10 Real Street",
	zipCode: "1000",
	rdoCode: "001",
	birCertificateOfRegistrationNo: "COR-123",
	ptuAccreditationNo: "",
	registeredEmail: "office@example.com",
	registeredPhone: "09170000000",
	businessTaxRegime: "vat",
}
describe("review access is separate from live registration", () => {
	it.each(["vat", "non_vat"])(
		"accepts completed %s profiles without requiring optional COR or PTU numbers",
		businessTaxRegime => {
			const profile = {
				...valid,
				businessTaxRegime,
				birCertificateOfRegistrationNo: undefined,
				ptuAccreditationNo: undefined,
			}
			expect(getCompanyReadinessIssues(profile)).toEqual([])
			expect(() => assertLiveCompanyProfile(profile)).not.toThrow()
		}
	)

	it.each([
		"tin",
		"businessAddress",
		"zipCode",
		"rdoCode",
		"registeredEmail",
		"registeredPhone",
	] as const)(
		"identifies missing %s consistently for profile forms and the posting guard",
		field => {
			for (const value of ["", " \t", undefined, null]) {
				const profile = { ...valid, [field]: value }
				expect(getCompanyReadinessIssues(profile)).toEqual([
					{ field, message: expect.stringMatching(/^Enter your company's /) },
				])
				expect(() => assertLiveCompanyProfile(profile)).toThrow(/Complete Company Profile/)
			}
		}
	)

	it.each([
		["tin", "TMP-company"],
		["businessAddress", "SAMPLE ONLY - 123 Sample Street"],
		["zipCode", "0000"],
		["rdoCode", "placeholder"],
		["registeredEmail", "office@placeholder.test"],
		["registeredPhone", "not-valid"],
		["birCertificateOfRegistrationNo", "SAMPLE-COR-DO-NOT-FILE"],
		["ptuAccreditationNo", "SAMPLE-PTU-NOT-VALID"],
	])("identifies invalid placeholder data in %s", (field, value) => {
		const profile = { ...valid, [field]: value }
		expect(getCompanyReadinessIssues(profile)).toEqual([{ field, message: expect.any(String) }])
		expect(() => assertLiveCompanyProfile(profile)).toThrow(/Complete Company Profile/)
	})

	it.each(["draft", "inactive", "unknown", "", null, undefined])(
		"explains why company status %s is not ready",
		status => {
			const profile = { ...valid, status }
			expect(getCompanyReadinessIssues(profile)).toEqual([
				{ field: "status", message: "Set the company status to Active." },
			])
			expect(() => assertLiveCompanyProfile(profile)).toThrow(/company status to Active/)
		}
	)

	it.each(["unconfigured", "unknown", "", null, undefined])(
		"requires an explicit operational tax registration instead of %s",
		businessTaxRegime => {
			const profile = { ...valid, businessTaxRegime }
			expect(getCompanyReadinessIssues(profile)).toEqual([
				{
					field: "businessTaxRegime",
					message: expect.stringMatching(/Select VAT registered or Non-VAT/),
				},
			])
			expect(() => assertLiveCompanyProfile(profile)).toThrow(/Business Tax Registration/)
		}
	)

	it("lets optional placeholder references be cleared rather than requiring replacements", () => {
		const profile = {
			...valid,
			birCertificateOfRegistrationNo: "SAMPLE-COR",
			ptuAccreditationNo: "TMP-PTU",
		}
		expect(getCompanyReadinessIssues(profile)).toEqual([
			{
				field: "birCertificateOfRegistrationNo",
				message: expect.stringMatching(/^Clear the placeholder COR reference/),
			},
			{
				field: "ptuAccreditationNo",
				message: expect.stringMatching(/^Clear the placeholder PTU number/),
			},
		])
		expect(
			getCompanyReadinessIssues({
				...profile,
				birCertificateOfRegistrationNo: "",
				ptuAccreditationNo: "",
			})
		).toEqual([])
	})

	it("reports actionable field details instead of the old historical-review message", () => {
		expect(() => assertLiveCompanyProfile({ ...valid, rdoCode: "" })).toThrow(
			"Enter your company's RDO code."
		)
	})

	it("returns deterministic field issues without mutating an incomplete profile", () => {
		const profile = Object.freeze({})
		const expectedFields = [
			"status",
			"businessTaxRegime",
			"tin",
			"businessAddress",
			"zipCode",
			"rdoCode",
			"registeredEmail",
			"registeredPhone",
		]
		expect(getCompanyReadinessIssues(profile).map(issue => issue.field)).toEqual(expectedFields)
		expect(getCompanyReadinessIssues(profile).map(issue => issue.field)).toEqual(expectedFields)
		expect(profile).toEqual({})
	})
})
