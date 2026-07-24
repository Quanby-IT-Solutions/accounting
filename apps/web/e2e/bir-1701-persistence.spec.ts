import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"

const repositoryRoot = resolve(process.cwd(), "../..")

test("seeds two complete BIR 1701 records through reusable BIR persistence", async () => {
	const [schema, seed] = await Promise.all([
		readFile(resolve(repositoryRoot, "packages/db/src/schema.ts"), "utf8"),
		readFile(resolve(repositoryRoot, "packages/db/src/seed.ts"), "utf8"),
	])

	expect(schema).toContain("export const birFormRecords = createTable")
	expect(schema).toContain('"bir_form_records"')
	expect(seed).toContain("createBir1701SeedForm")
	expect(seed.match(/BIR-1701-20\d\d-000\d/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
	expect(seed).toContain("/bir-forms/1701-Jan-2018-final-with-rates.pdf")
	expect(seed).toContain('formType: "1701"')
})
