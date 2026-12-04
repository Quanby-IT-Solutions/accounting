import { createHash } from "node:crypto"
import {
	chmodSync,
	createReadStream,
	existsSync,
	lstatSync,
	statSync,
	writeFileSync,
} from "node:fs"
import { basename, resolve } from "node:path"
import type pg from "pg"

import {
	buildCasClientPortfolioPlan,
	CAS_PORTFOLIO_SOURCE_TABLES,
} from "./cas-client-portfolio-plan.js"
import { assertCasSeedTarget, parseCasSeedArguments } from "./cas-invoice-seed.js"
import { readDumpTables } from "./pg-dump-copy.js"

type Client = Pick<pg.Client, "query">
type Arguments = ReturnType<typeof parseCasSeedArguments> & {
	firmIds: string[]
	unlinkedFirmId: string
}
const FORMAT = "cas-client-portfolio-restoration-v1"
const PLATFORM = "b6fe9000-253a-4a80-9fa6-000000000001"
const BUSINESS_TABLES = [
	"sales_invoice",
	"sales_invoice_line",
	"sales_payments",
	"sales_returns",
	"refund_transactions",
	"adjustment_documents",
	"gl_journal_entries",
	"gl_journal_entry_lines",
	"transaction_documents",
]

export function parseCasClientPortfolioArguments(args: string[]): Arguments {
	const firmIds: string[] = [],
		remaining: string[] = []
	let unlinkedFirmId: string | undefined
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--firm-id" && args[i + 1]) firmIds.push(args[++i]!)
		else if (args[i] === "--unlinked-firm" && args[i + 1] && !unlinkedFirmId)
			unlinkedFirmId = args[++i]!
		else remaining.push(args[i]!)
	}
	if (
		firmIds.length < 1 ||
		new Set(firmIds).size !== firmIds.length ||
		!unlinkedFirmId ||
		!firmIds.includes(unlinkedFirmId)
	)
		throw new Error(
			"Choose unique --firm-id values and an explicit --unlinked-firm from those firms"
		)
	return { ...parseCasSeedArguments(remaining), firmIds: firmIds.sort(), unlinkedFirmId }
}

function reportFile(path: string, report: unknown) {
	if (existsSync(path) && !lstatSync(path).isFile())
		throw new Error("Report must be a regular private file")
	writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
	chmodSync(path, 0o600)
}

async function fileHash(path: string) {
	const digest = createHash("sha256")
	for await (const part of createReadStream(path)) digest.update(part)
	return digest.digest("hex")
}

async function businessFingerprints(client: Client) {
	const fingerprints: Record<string, { rows: number; hash: string }> = {}
	for (const table of BUSINESS_TABLES) {
		const result = await client.query(
			`SELECT count(*)::int AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY id::text),'')) AS hash FROM public.${table} t`
		)
		fingerprints[table] = result.rows[0]
	}
	return fingerprints
}

/** Restore company-management metadata only; original invoice seller IDs never change. */
export async function seedCasClientPortfolios(client: Client, args: Arguments) {
	assertCasSeedTarget((await client.query("SELECT current_database() AS name")).rows[0]?.name)
	if (args.apply && args.expectedDatabase !== "invoicing")
		throw new Error("Explicit invoicing target required")
	if (resolve(args.reportPath) === resolve(args.backupPath))
		throw new Error("Report must not replace backup")
	const sourceStat = statSync(args.backupPath)
	if (!sourceStat.isFile()) throw new Error("CAS backup must be a regular file")
	if (existsSync(args.reportPath)) {
		const reportStat = statSync(args.reportPath)
		if (sourceStat.dev === reportStat.dev && sourceStat.ino === reportStat.ino)
			throw new Error("The report must not replace the backup")
	}
	const sourceSha256 = await fileHash(args.backupPath)
	const source = await readDumpTables(args.backupPath, CAS_PORTFOLIO_SOURCE_TABLES)
	if (sourceSha256 !== (await fileHash(args.backupPath)))
		throw new Error("CAS backup changed during inspection")
	const plan = buildCasClientPortfolioPlan(source, args.firmIds, args.unlinkedFirmId)
	const operationKey = createHash("sha256")
		.update(JSON.stringify([FORMAT, sourceSha256, [...args.firmIds].sort(), args.unlinkedFirmId]))
		.digest("hex")
	const report = {
		format: FORMAT,
		state: "planned",
		alreadyRestored: false,
		source: basename(args.backupPath),
		sourceSha256,
		operationKey,
		firms: args.firmIds,
		unlinkedFirmId: args.unlinkedFirmId,
		totals: plan.totals,
		invoiceCount: plan.invoiceCount,
		companies: plan.companies,
		changedCompanies: [] as {
			companyId: string
			previousManagerId: string | null
			managerId: string | null
			previousType: string
			workspaceType: string
		}[],
		invalidatedSessions: 0,
		businessFingerprints: {} as Awaited<ReturnType<typeof businessFingerprints>>,
	}
	reportFile(args.reportPath, report)
	await client.query(
		args.apply
			? "BEGIN ISOLATION LEVEL REPEATABLE READ"
			: "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
	)
	try {
		await client.query("SET LOCAL lock_timeout = '10s'")
		if (args.apply) await client.query("SELECT pg_advisory_xact_lock(764320167)")
		const previous = (
			await client.query(
				"SELECT manifest FROM public.invoicing_seed_imports WHERE source_sha256=$1",
				[operationKey]
			)
		).rows[0]?.manifest

		const imported = (
			await client.query(
				"SELECT manifest FROM public.invoicing_seed_imports WHERE source_sha256=$1",
				[sourceSha256]
			)
		).rows[0]?.manifest
		if (imported?.format !== "cas-invoice-import-v1" || imported.state !== "completed")
			throw new Error("The matching invoice import must be complete first")
		const importedIds = new Set(
			(imported.changes?.companyOwnership ?? []).map((row: { companyId: string }) => row.companyId)
		)
		if (plan.companies.some(row => !importedIds.has(row.companyId)))
			throw new Error("Portfolio contains a company outside the completed invoice import")
		const targets = (
			await client.query(
				`SELECT id,legal_name,trade_name,tin,managing_firm_company_id,workspace_type,workspace_status FROM public.companies WHERE id=ANY($1::text[]) ORDER BY id${
					args.apply ? " FOR UPDATE" : ""
				}`,
				[plan.companies.map(row => row.companyId)]
			)
		).rows
		const byId = new Map(targets.map(row => [row.id, row]))
		for (const row of plan.companies) {
			const live = byId.get(row.companyId)
			if (
				!live ||
				live.legal_name !== row.legalName ||
				live.trade_name !== row.tradeName ||
				live.tin !== row.tin
			)
				throw new Error("Original company identity conflict; companies preserved")
			const managerId = row.isFirm ? live.managing_firm_company_id : row.firmId
			if (
				row.isFirm
					? live.managing_firm_company_id !== PLATFORM
					: ![PLATFORM, row.firmId].includes(live.managing_firm_company_id)
			)
				throw new Error("Company management changed; existing assignment preserved")
			if (!row.isFirm && live.workspace_type !== "business")
				throw new Error("Client company type changed; existing assignment preserved")
			if (row.isFirm && !["business", "accounting_firm"].includes(live.workspace_type))
				throw new Error("Firm company type conflict")
			const workspaceType = row.isFirm ? "accounting_firm" : live.workspace_type
			if (managerId !== live.managing_firm_company_id || workspaceType !== live.workspace_type)
				report.changedCompanies.push({
					companyId: row.companyId,
					previousManagerId: live.managing_firm_company_id,
					managerId,
					previousType: live.workspace_type,
					workspaceType,
				})
		}
		if (previous) {
			if (previous.format !== FORMAT || previous.state !== "completed")
				throw new Error("Portfolio restoration marker conflict")
			if (report.changedCompanies.length)
				throw new Error(
					"Portfolio management changed since restoration; existing assignment preserved"
				)
			await client.query("ROLLBACK")
			const replay = { ...previous, alreadyRestored: true }
			reportFile(args.reportPath, replay)
			return replay as typeof report
		}
		const invoices = source.get("sales_invoice")!,
			idIndex = invoices.columns.indexOf("id"),
			companyIndex = invoices.columns.indexOf("company_id"),
			transactionIndex = invoices.columns.indexOf("transaction_no")
		const liveInvoices = (
			await client.query(
				"SELECT id,company_id,transaction_no FROM public.sales_invoice WHERE id=ANY($1::int[])",
				[invoices.rows.map(row => Number(row[idIndex]))]
			)
		).rows
		const liveById = new Map(liveInvoices.map(row => [String(row.id), row]))
		if (
			invoices.rows.some(
				row =>
					liveById.get(row[idIndex]!)?.company_id !== row[companyIndex] ||
					liveById.get(row[idIndex]!)?.transaction_no !== row[transactionIndex]
			)
		)
			throw new Error("Original invoice identity is missing or changed")
		report.businessFingerprints = await businessFingerprints(client)
		if (!args.apply) {
			await client.query("ROLLBACK")
			reportFile(args.reportPath, report)
			return report
		}
		for (const row of report.changedCompanies)
			await client.query(
				"UPDATE public.companies SET managing_firm_company_id=$2,workspace_type=$3,updated_at=now() WHERE id=$1",
				[row.companyId, row.managerId, row.workspaceType]
			)
		const invalidated = report.changedCompanies.length
			? await client.query(
					'DELETE FROM public.sessions WHERE user_id IN (SELECT id FROM public.users WHERE company_id=ANY($1::text[]) AND "isAdmin"=true)',
					[args.firmIds]
				)
			: null
		report.invalidatedSessions = invalidated?.rowCount ?? 0
		const after = await businessFingerprints(client)
		if (JSON.stringify(after) !== JSON.stringify(report.businessFingerprints))
			throw new Error("Business record fingerprint changed; restoration rolled back")
		report.state = "completed"
		await client.query(
			"INSERT INTO public.invoicing_seed_imports (source_sha256,source_name,manifest,completed_at) VALUES ($1,$2,$3,now())",
			[operationKey, FORMAT, JSON.stringify(report)]
		)
		await client.query("COMMIT")
	} catch (error) {
		await client.query("ROLLBACK")
		throw error
	}
	reportFile(args.reportPath, report)
	return report
}
