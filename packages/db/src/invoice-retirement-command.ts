import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"
import { InvoiceRetirementError, runInvoiceRetirement } from "./invoice-retirement.js"

export function parseInvoiceRetirementArguments(args: string[]) {
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	let apply = false,
		archiveOnly = false,
		expectedDatabase: string | undefined,
		planFile: string | undefined
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--apply" && !apply) apply = true
		else if (args[i] === "--archive-only" && !archiveOnly) archiveOnly = true
		else if (args[i] === "--expected-database" && !expectedDatabase && args[i + 1])
			expectedDatabase = args[++i]
		else if (args[i] === "--approved-plan" && !planFile && args[i + 1]) planFile = args[++i]
		else throw new InvoiceRetirementError("INVOICE_RETIREMENT_INVALID_ARGUMENTS")
	}
	if (apply && archiveOnly) throw new InvoiceRetirementError("INVOICE_RETIREMENT_MODES_EXCLUSIVE")
	if (
		(expectedDatabase !== undefined && !/^[a-zA-Z0-9_-]{1,63}$/.test(expectedDatabase)) ||
		((apply || archiveOnly) && (!expectedDatabase || !planFile))
	)
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED")
	if (!apply && !archiveOnly && planFile)
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_INVALID_ARGUMENTS")
	return { help: false as const, apply, archiveOnly, expectedDatabase, planFile }
}

export async function mainInvoiceRetirement(args: string[], environment = process.env) {
	const options = parseInvoiceRetirementArguments(args)
	if (options.help) {
		console.log(
			"retire:invoice-models [--expected-database NAME] [--archive-only|--apply --approved-plan FILE]\nDefault: enforced read-only inspection. Archive-only preserves all live source tables; apply retires them after exact evidence is verified. Both require a reviewed plan and expected database, and never invoke seeds or migrations."
		)
		return
	}
	if (!environment.DATABASE_URL)
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_DATABASE_URL_REQUIRED")
	const approvedSources = options.planFile
		? JSON.parse(readFileSync(options.planFile, "utf8")).sourceState
		: undefined
	const client = new pg.Client({
		...databaseConnectionOptions(environment.DATABASE_URL, environment),
		connectionTimeoutMillis: 5000,
		query_timeout: 35000,
	})
	console.log(
		JSON.stringify(
			await runInvoiceRetirement(client, {
				apply: options.apply,
				archiveOnly: options.archiveOnly,
				expectedDatabase: options.expectedDatabase,
				approvedSources,
			})
		)
	)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config({ quiet: true })
	mainInvoiceRetirement(process.argv.slice(2)).catch(error => {
		console.error(
			error instanceof InvoiceRetirementError ? error.code : "INVOICE_RETIREMENT_COMMAND_FAILED"
		)
		process.exitCode = 1
	})
}
