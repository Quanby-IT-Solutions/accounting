import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import test from "node:test"

const read = path => readFileSync(resolve(import.meta.dirname, "../../apps/web", path), "utf8")

test("setup asks for the number range only, while the template page keeps the permit fields", () => {
	const setup = read("features/sales-invoice-official-receipt/components/invoice-series-setup.tsx")
	assert.match(setup, /\{rangeOnly \? null : \(\s*<details/)
	assert.match(setup, /\{props\.rangeOnly \? null : \(\s*<div[^>]*>\s*<BranchSeriesSetup/)
	// Company invoices never print a prefix, so setup does not ask for one.
	assert.match(setup, /\{rangeOnly\s*\? null\s*: renderField\(\{\s*key: "prefix"/)
	assert.match(setup, /\["startNo", "nextNo", "endNo"\] as const/)
	assert.match(setup, /FOOTER_FIELDS\.map/)
	// Outside setup the Invoice Template page still offers the loose-leaf permit.
	assert.match(
		read("app/(site)/(workspace)/accounting/receipt-template/page.tsx"),
		/isOnboarding\s*\?\s*\{\s*rangeOnly: true/
	)
	// Branch series and their PTU stay in Settings.
	assert.match(read("app/(site)/(workspace)/settings/branches/page.tsx"), /id="ptu-no"/)
})
