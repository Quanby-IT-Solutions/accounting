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
	it("accepts completed profiles without inventing optional COR or PTU numbers", () =>
		expect(() =>
			assertLiveCompanyProfile({ ...valid, birCertificateOfRegistrationNo: "" })
		).not.toThrow())
	it.each([
		{ businessAddress: "SAMPLE ONLY - 123 Sample Street" },
		{ zipCode: "0000" },
		{ birCertificateOfRegistrationNo: "SAMPLE-COR-DO-NOT-FILE" },
		{ ptuAccreditationNo: "SAMPLE-PTU-NOT-VALID" },
		{ businessTaxRegime: "unconfigured" },
		{ rdoCode: "" },
	])("refuses live posting with placeholder/unconfigured fields %j", replacement => {
		expect(() => assertLiveCompanyProfile({ ...valid, ...replacement })).toThrow(
			/Historical review access/
		)
	})
})
