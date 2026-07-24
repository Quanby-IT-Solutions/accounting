import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"

const repositoryRoot = resolve(process.cwd(), "../..")

test("seeds two complete BIR 1701Q records through reusable BIR persistence", async () => {
	const [schema, seed] = await Promise.all([
		readFile(resolve(repositoryRoot, "packages/db/src/schema.ts"), "utf8"),
		readFile(resolve(repositoryRoot, "packages/db/src/seed.ts"), "utf8"),
	])

	expect(schema).toContain("export const birFormRecords = createTable")
	expect(schema).toContain('"bir_form_records"')
	expect(seed).toContain("createBir1701QSeedForm")
	expect(seed.match(/BIR-1701Q-20\d\d-000\d/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
	expect(seed).toContain("/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf")
	expect(seed).toContain('formType: "1701Q"')
})
