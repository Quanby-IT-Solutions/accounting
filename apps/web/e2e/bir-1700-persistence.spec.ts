import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"

const repositoryRoot = resolve(process.cwd(), "../..")

test("defines reusable BIR form persistence and seeds two BIR 1700 records", async () => {
	const [schema, migration, seed] = await Promise.all([
		readFile(resolve(repositoryRoot, "packages/db/src/schema.ts"), "utf8"),
		readFile(
			resolve(repositoryRoot, "packages/db/src/migrations/20260724160000_add_bir_form_records.sql"),
			"utf8"
		),
		readFile(resolve(repositoryRoot, "packages/db/src/seed.ts"), "utf8"),
	])

	expect(schema).toContain("export const birFormRecords = createTable")
	expect(schema).toContain('"bir_form_records"')
	for (const field of [
		"formType",
		"formVersion",
		"formNumber",
		"filingYear",
		"formData",
		"templatePath",
	]) {
		expect(schema).toContain(field)
	}
	expect(migration).toContain("CREATE TABLE")
	expect(migration).toContain('"bir_form_records"')
	expect(seed).toContain("birFormRecords")
	expect(seed.match(/BIR-1700-20\d\d-000\d/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
	expect(seed).toContain("/bir-forms/1700-Jan-2018-ENCS-v6.pdf")
})
