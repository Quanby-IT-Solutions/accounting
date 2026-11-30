import { spawnSync } from "node:child_process"
import { join } from "node:path"

describe("statutory books against a migrated database", () => {
	it("reads all five books and a Z reading when refunded is not an invoice status", () => {
		const result = spawnSync(
			join(__dirname, "../../../../node_modules/.bin/tsx"),
			[
				"--tsconfig",
				join(__dirname, "../../../../tsconfig.json"),
				join(__dirname, "sales-summary.pglite.run.ts"),
			],
			{ encoding: "utf8" }
		)
		if (result.status !== 0) throw new Error(result.stderr || result.stdout)
		expect(result.stdout).toContain("books ok")
	}, 120000)
})
