import { spawnSync } from "node:child_process"
import { join } from "node:path"

describe("pending BIR migrations do not break current accounting", () => {
	it("runs company profile, invoice, and receipt checks on PGlite before and after the migrations", () => {
		if (!process.env.WORKSPACE_TEST_PGLITE_MODULE) {
			return
		}
		const result = spawnSync(
			join(__dirname, "../../../node_modules/.bin/tsx"),
			[
				"--tsconfig",
				join(__dirname, "../../../tsconfig.json"),
				join(__dirname, "schema-capability.pglite.run.ts"),
			],
			{
				encoding: "utf8",
				env: process.env,
			}
		)
		if (result.status !== 0) {
			throw new Error(result.stderr || result.stdout)
		}
		expect(result.stdout).toContain("ok")
	})
})
