import { createHash } from "node:crypto"

import { TaxpayerExportPackage } from "./taxpayer-export-format"

it("retains exact decimal values and hashes the bytes of each dataset", () => {
	const result = new TaxpayerExportPackage(4_096)
	const rows = '[{"id":1,"amount":99999999999999.97}]'
	result.add("invoices", 1, rows)
	const file = result.finish("company-a", "2026-12-07T02:00:00.000Z")
	expect(file.toString()).toContain(rows)
	expect(JSON.parse(file.toString()).manifest).toMatchObject({
		sections: [
			{
				name: "invoices",
				count: 1,
				byteSize: Buffer.byteLength(rows),
				sha256: createHash("sha256").update(rows).digest("hex"),
			},
		],
	})
})

it("refuses to publish a package beyond the response limit", () => {
	const result = new TaxpayerExportPackage(10)
	expect(() => result.add("invoices", 1, '["too much data"]')).toThrow()
})
