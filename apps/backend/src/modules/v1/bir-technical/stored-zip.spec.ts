import { sha256, zipStored } from "./stored-zip"

describe("transition package", () => {
	it("stores the files and a SHA-256 manifest", () => {
		const invoices = "id,invoice_no\n1,000001\n"
		const zip = zipStored([
			{ name: "invoices.csv", body: invoices },
			{ name: "SHA256SUMS.txt", body: `${sha256(invoices)}  invoices.csv\n` },
		])
		expect(zip.subarray(0, 2).toString()).toBe("PK")
		expect(sha256(zip)).toMatch(/^[a-f0-9]{64}$/)
		expect(zip.includes(Buffer.from("invoices.csv"))).toBe(true)
		expect(zip.includes(Buffer.from("SHA256SUMS.txt"))).toBe(true)
	})
})
