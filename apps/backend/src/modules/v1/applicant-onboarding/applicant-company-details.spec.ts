import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "../setup/setup.service"
import { companyDetailsFromApplication, tinWithBranchCode } from "./applicant-company-details"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const details = {
	legalName: "Client Corporation",
	tin: "123-456-789",
	branchCode: "00000",
	address: "1 Client Street, Legazpi City 4500",
	phone: " 0917 123 4567 ",
	taxpayerSize: "Micro (less than ₱3 million)",
}

describe("company details from an approved application", () => {
	it("carries over what the applicant already gave", () => {
		expect(companyDetailsFromApplication(details, "owner@client.example")).toEqual({
			registeredEmail: "owner@client.example",
			registeredPhone: "0917 123 4567",
			zipCode: "4500",
			registeringOffice: "head_office",
			vatTaxpayerClassification: "micro",
		})
	})

	it("leaves unclear answers blank instead of guessing", () => {
		const result = companyDetailsFromApplication(
			{ ...details, taxpayerSize: "Not sure", address: "4500 Client Street, Legazpi City" },
			"owner@client.example"
		)
		expect(result.vatTaxpayerClassification).toBe("")
		expect(result.zipCode).toBe("")
	})

	it.each([
		["Legazpi City, 4500 Philippines", "4500"],
		["Legazpi City 45001", ""],
		["Unit 12", ""],
	])("reads the ZIP code of %s as %p", (address, zipCode) => {
		expect(companyDetailsFromApplication({ ...details, address }, "a@b.example").zipCode).toBe(
			zipCode
		)
	})

	it("treats a branch code other than 00000 as a branch", () => {
		expect(
			companyDetailsFromApplication({ ...details, branchCode: "00012" }, "a@b.example")
				.registeringOffice
		).toBe("branch")
	})

	it("shows a nine-digit TIN with its branch code and leaves other values alone", () => {
		expect(tinWithBranchCode("123456789", "00012")).toBe("123-456-789-00012")
		expect(tinWithBranchCode("123-456-789-00000", "00000")).toBe("123-456-789-00000")
		expect(tinWithBranchCode("", "00000")).toBe("")
	})
})

describe("Company Profile read for a newly approved company", () => {
	function fixture(status: string, saved: Record<string, unknown> = {}, approved = true) {
		const service = new SetupService()
		const dialect = new PgDialect()
		const queries: string[] = []
		const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
			const query = dialect.sqlToQuery(statement).sql
			queries.push(query)
			if (query.includes("application.payload"))
				return { rows: approved ? [{ details, email: "owner@client.example" }] : [] }
			if (query.includes('"status"::text'))
				return {
					rows: [
						{
							id: "company",
							tin: "123456789",
							branchCode: "00000",
							zipCode: "",
							registeredEmail: "",
							registeredPhone: "",
							vatTaxpayerClassification: "small",
							status,
							...saved,
						},
					],
				}
			return { rows: [] }
		})
		Object.defineProperty(service, "db", { value: { execute } })
		jest
			.spyOn(service as unknown as { getUserCompanyId: () => Promise<string> }, "getUserCompanyId")
			.mockResolvedValue("company")
		return { service, queries }
	}

	it("fills the blanks from the application without writing", async () => {
		const { service, queries } = fixture("draft", { registeredPhone: "(052) 123 4567" })
		const { records } = await service.listModuleRecords("owner", "company-profile")
		expect(records[0]).toMatchObject({
			tin: "123-456-789-00000",
			zipCode: "4500",
			registeredEmail: "owner@client.example",
			registeredPhone: "(052) 123 4567",
			registeringOffice: "Head office",
			vatTaxpayerClassification: "micro",
			status: "Draft",
		})
		expect(queries.every(query => /^\s*SELECT/i.test(query))).toBe(true)
	})

	it("never touches a saved profile", async () => {
		const { service, queries } = fixture("active")
		const { records } = await service.listModuleRecords("owner", "company-profile")
		expect(records[0]).toMatchObject({ registeredEmail: "", vatTaxpayerClassification: "small" })
		expect(queries.some(query => query.includes("application.payload"))).toBe(false)
	})

	it("keeps a draft company without an application as it is", async () => {
		const { service } = fixture("draft", {}, false)
		const { records } = await service.listModuleRecords("owner", "company-profile")
		expect(records[0]).toMatchObject({ tin: "123456789", registeredEmail: "" })
	})
})
