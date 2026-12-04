import assert from "node:assert/strict"
import { test } from "node:test"

import {
	parseCasClientPortfolioArguments,
	seedCasClientPortfolios,
} from "../dist/cas-client-portfolio-seed.js"

test("portfolio restoration defaults to inspection and requires explicit firm and unlinked ownership choices", () => {
	const args = [
		"--cas-backup",
		"/backup.sql",
		"--report-file",
		"/report.json",
		"--firm-id",
		"firm-a",
		"--firm-id",
		"firm-b",
		"--unlinked-firm",
		"firm-b",
	]
	assert.equal(parseCasClientPortfolioArguments(args).apply, false)
	assert.equal(parseCasClientPortfolioArguments(args).unlinkedFirmId, "firm-b")
	assert.throws(() => parseCasClientPortfolioArguments(args.slice(0, -2)))
	assert.throws(() => parseCasClientPortfolioArguments([...args, "--firm-id", "firm-a"]))
	assert.throws(() => parseCasClientPortfolioArguments([...args, "--apply"]))
	assert.throws(() => parseCasClientPortfolioArguments([...args.slice(0, -1), "other"]))
})

test("portfolio restoration refuses the original CAS database before reading the backup or mutating anything", async () => {
	const statements = []
	const client = {
		query: async sql => {
			statements.push(sql)
			return { rows: [{ name: "accounting_pos" }] }
		},
	}
	await assert.rejects(
		() =>
			seedCasClientPortfolios(client, {
				backupPath: "/not-read",
				reportPath: "/not-written",
				firmIds: ["a"],
				unlinkedFirmId: "a",
				apply: true,
				expectedDatabase: "invoicing",
			}),
		/no changes made/
	)
	assert.equal(statements.length, 1)
})

test("portfolio reports cannot overwrite the backup through a hard link", async () => {
	const { mkdtempSync, writeFileSync, linkSync, readFileSync, rmSync } = await import("node:fs")
	const { tmpdir } = await import("node:os")
	const { join } = await import("node:path")
	const folder = mkdtempSync(join(tmpdir(), "cas-portfolio-hardlink-"))
	try {
		const backupPath = join(folder, "backup.sql"),
			reportPath = join(folder, "report.json")
		writeFileSync(backupPath, "original backup")
		linkSync(backupPath, reportPath)
		await assert.rejects(
			() =>
				seedCasClientPortfolios(
					{ query: async () => ({ rows: [{ name: "invoicing" }] }) },
					{
						backupPath,
						reportPath,
						firmIds: ["firm"],
						unlinkedFirmId: "firm",
						apply: false,
					}
				),
			/must not replace the backup/
		)
		assert.equal(readFileSync(backupPath, "utf8"), "original backup")
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
})
