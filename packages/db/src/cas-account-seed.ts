import { createHash } from "node:crypto"
import { chmodSync, createReadStream, existsSync, lstatSync, writeFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import type pg from "pg"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
} from "@repo/contracts"

import { buildCasAccountPlan } from "./cas-account-plan.js"
import { assertCasSeedTarget, parseCasSeedArguments } from "./cas-invoice-seed.js"
import { readDumpTables, type DumpTable } from "./pg-dump-copy.js"

type Client = Pick<pg.Client, "query">
type Arguments = ReturnType<typeof parseCasSeedArguments> & { companyIds: string[] }
const FORMAT = "cas-home-account-restoration-v1"
const SOURCE_TABLES = new Set([
	"companies",
	"branches",
	"users",
	"accounts",
	"two_factors",
	"user_page_access",
	"password_history",
])

type RestoredPasswordHistory = { passwordHash: string; createdAt: string | null }
const compatiblePasswordHash = (value: string | null | undefined): value is string =>
	/^([a-f0-9]{32}):([a-f0-9]{128})$/i.test(value ?? "")

/** Keep source chronology, including microseconds, so the existing last-five policy survives. */
export function planCasAccountPasswordHistory(
	table: DumpTable | undefined,
	selected: readonly { userId: string; passwordHash: string }[]
): Map<string, RestoredPasswordHistory[]> {
	const required = ["id", "user_id", "password_hash", "created_at"]
	if (
		!table ||
		new Set(table.columns).size !== table.columns.length ||
		required.some(column => !table.columns.includes(column)) ||
		table.rows.some(row => row.length !== table.columns.length)
	)
		throw new Error("INVALID_SOURCE_PASSWORD_HISTORY_TABLE")
	const planned = new Map<string, RestoredPasswordHistory[]>()
	for (const user of selected) {
		if (!user.userId || planned.has(user.userId) || !compatiblePasswordHash(user.passwordHash))
			throw new Error("INVALID_PASSWORD_HISTORY_ACCOUNT")
		planned.set(user.userId, [])
	}
	const indices = Object.fromEntries(
		required.map(column => [column, table.columns.indexOf(column)])
	)
	const identities = new Set<string>()
	const timestampKey = (value: string | null | undefined) => {
		if (!value || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(value))
			throw new Error("INVALID_SOURCE_PASSWORD_HISTORY_TIMESTAMP")
		const normalized = value.replace(" ", "T")
		const date = new Date(`${normalized}Z`)
		if (
			!Number.isFinite(date.getTime()) ||
			date.toISOString().slice(0, 19) !== normalized.slice(0, 19)
		)
			throw new Error("INVALID_SOURCE_PASSWORD_HISTORY_TIMESTAMP")
		return `${normalized.slice(0, 19)}.${(normalized.split(".")[1] ?? "").padEnd(6, "0")}`
	}
	for (const row of table.rows) {
		const userId = row[indices.user_id!]!
		if (!userId || !planned.has(userId)) continue
		const id = row[indices.id!],
			passwordHash = row[indices.password_hash!],
			createdAt = row[indices.created_at!]
		if (!id || identities.has(id) || !compatiblePasswordHash(passwordHash))
			throw new Error("INVALID_SOURCE_PASSWORD_HISTORY_ROW")
		timestampKey(createdAt)
		identities.add(id)
		planned.get(userId)!.push({ passwordHash, createdAt: createdAt! })
	}
	for (const user of selected) {
		const history = planned.get(user.userId)!
		history.sort((a, b) => timestampKey(a.createdAt).localeCompare(timestampKey(b.createdAt)))
		if (!history.some(row => row.passwordHash === user.passwordHash))
			history.push({ passwordHash: user.passwordHash, createdAt: null })
	}
	return planned
}

export function parseCasAccountArguments(args: string[]): Arguments {
	const companyIds: string[] = [],
		rest: string[] = []
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--company-id" && args[i + 1]) companyIds.push(args[++i]!)
		else rest.push(args[i]!)
	}
	if (!companyIds.length || new Set(companyIds).size !== companyIds.length)
		throw new Error("Choose each original --company-id exactly once")
	return { ...parseCasSeedArguments(rest), companyIds: companyIds.sort() }
}

function saveReport(path: string, report: unknown) {
	if (existsSync(path) && !lstatSync(path).isFile())
		throw new Error("Report must be a regular private file")
	writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
	chmodSync(path, 0o600)
}

/** Restore only previously imported archival identities, never overwrite a live account. */
export async function seedCasAccounts(client: Client, args: Arguments) {
	const database = (await client.query("SELECT current_database() AS name")).rows[0]?.name
	assertCasSeedTarget(database)
	if (args.apply && args.expectedDatabase !== "invoicing")
		throw new Error("Explicit invoicing target required")
	if (resolve(args.backupPath) === resolve(args.reportPath))
		throw new Error("Report must not replace the backup")
	const digest = createHash("sha256")
	for await (const chunk of createReadStream(args.backupPath)) digest.update(chunk)
	const sourceSha256 = digest.digest("hex")
	const companyIds = [...new Set(args.companyIds)].sort()
	const restorationKey = createHash("sha256")
		.update(JSON.stringify([FORMAT, sourceSha256, companyIds]))
		.digest("hex")
	const source = await readDumpTables(args.backupPath, SOURCE_TABLES)
	const plan = buildCasAccountPlan(source, companyIds)
	const passwordHistories = planCasAccountPasswordHistory(
		source.get("password_history"),
		plan.users.map(user => ({ userId: user.source.id!, passwordHash: user.credential.password! }))
	)
	const report = {
		format: FORMAT,
		state: "planned",
		alreadyRestored: false,
		database,
		source: basename(args.backupPath),
		sourceSha256,
		restorationKey,
		companyIds,
		accounts: plan.users.map(user => ({
			id: user.source.id,
			email: user.source.email,
			name: user.source.name,
			companyId: user.companyId,
			access: user.isClientAdmin ? "Client administrator — all branches" : "Assigned branch",
			sourceBranchId: user.sourceBranchId,
			branchId: null as string | null,
			role: user.source.role,
			isAdmin: user.source.isAdmin === "t",
			suspended: user.source.is_suspended === "t",
			locked: !!user.source.locked_at,
			mustChangePassword: user.source.must_change_password === "t",
		})),
		issues: plan.issues,
	}
	// Check report writability before committing any credentials; never include hashes or tokens.
	saveReport(args.reportPath, report)
	await client.query(args.apply ? "BEGIN" : "BEGIN READ ONLY")
	try {
		await client.query("SET LOCAL lock_timeout = '10s'")
		if (args.apply) await client.query("SELECT pg_advisory_xact_lock(764320166)")
		const previous = (
			await client.query("SELECT manifest FROM invoicing_seed_imports WHERE source_sha256=$1", [
				restorationKey,
			])
		).rows[0]?.manifest
		if (previous) {
			if (previous.format !== FORMAT || previous.state !== "completed")
				throw new Error("Account restoration marker conflict")
			await client.query("ROLLBACK")
			const replay = { ...previous, alreadyRestored: true }
			saveReport(args.reportPath, replay)
			return replay as typeof report
		}
		const invoiceImport = (
			await client.query("SELECT manifest FROM invoicing_seed_imports WHERE source_sha256=$1", [
				sourceSha256,
			])
		).rows[0]?.manifest
		if (invoiceImport?.format !== "cas-invoice-import-v1" || invoiceImport?.state !== "completed")
			throw new Error("Restore the matching invoice backup before its accounts")
		const branchMap = invoiceImport.idMaps?.branches as Record<string, string> | undefined
		const lock = args.apply ? " FOR UPDATE" : ""
		for (const company of plan.companies) {
			const current = (
				await client.query(
					`SELECT id,legal_name,trade_name FROM companies WHERE id=$1${
						args.apply ? " FOR SHARE" : ""
					}`,
					[company.id]
				)
			).rows[0]
			if (
				!current ||
				current.legal_name !== company.legal_name ||
				current.trade_name !== company.trade_name
			)
				throw new Error("Original company identity conflict")
		}
		const branchIds = new Map<string, string>()
		for (const user of plan.users) {
			const row = user.source
			const current = (
				await client.query(
					`SELECT id,email,role,"isAdmin",company_id,branch_id,is_suspended,two_factor_enabled,password,must_change_password, locked_at IS NOT DISTINCT FROM $2::timestamp AS same_lock FROM users WHERE id=$1${
						lock
					}`,
					[row.id, row.locked_at]
				)
			).rows[0]
			const originalBranch = row.branch_id ? branchMap?.[row.branch_id] : null
			if (
				!current ||
				current.email !== row.email ||
				current.company_id !== user.companyId ||
				current.role !== row.role ||
				current.isAdmin !== (row.isAdmin === "t") ||
				!current.is_suspended ||
				current.two_factor_enabled ||
				current.password !== "" ||
				current.must_change_password !== (row.must_change_password === "t") ||
				!current.same_lock ||
				String(current.branch_id ?? "") !== String(originalBranch ?? "")
			)
				throw new Error("Original archival user changed; existing account preserved")
			const existing = (
				await client.query(
					"SELECT (SELECT count(*) FROM accounts WHERE user_id=$1 OR (provider_id='credential' AND account_id=$1))::int AS credentials,(SELECT count(*) FROM two_factors WHERE user_id=$1)::int AS mfa,(SELECT count(*) FROM user_page_access WHERE user_id=$1)::int AS grants,(SELECT count(*) FROM password_history WHERE user_id=$1)::int AS history",
					[row.id]
				)
			).rows[0]
			if (existing.credentials || existing.mfa || existing.grants || existing.history)
				throw new Error("Existing account security state preserved; restoration aborted")
			if (user.sourceBranchId) {
				const mapped = branchMap?.[user.sourceBranchId]
				if (!mapped || !/^[1-9]\d*$/.test(mapped))
					throw new Error("Imported branch mapping unavailable")
				const branch = (
					await client.query(
						`SELECT id FROM branches WHERE id=$1 AND company_id=$2 AND is_active=true AND status='active'${
							args.apply ? " FOR SHARE" : ""
						}`,
						[mapped, user.companyId]
					)
				).rows[0]
				if (!branch) throw new Error("Assigned branch is unavailable in the original company")
				branchIds.set(row.id!, mapped)
			}
		}
		report.accounts.forEach(account => {
			account.branchId = branchIds.get(account.id!) ?? null
		})
		if (!args.apply) {
			await client.query("ROLLBACK")
			saveReport(args.reportPath, report)
			return report
		}
		const grants = source.get("user_page_access")!
		const grantUser = grants.columns.indexOf("user_id"),
			grantRoute = grants.columns.indexOf("route_path")
		for (const user of plan.users) {
			const row = user.source,
				credential = user.credential
			await client.query(
				"INSERT INTO accounts (id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES ($1,$2,'credential',$2,$3,$4,$5)",
				[credential.id, row.id, credential.password, credential.created_at, credential.updated_at]
			)
			for (const history of passwordHistories.get(row.id!)!)
				await client.query(
					"INSERT INTO password_history (user_id,password_hash,created_at) VALUES ($1,$2,COALESCE($3::timestamp,now()))",
					[row.id, history.passwordHash, history.createdAt]
				)
			await client.query(
				"UPDATE users SET branch_id=$2,is_suspended=$3,password_expires_at=NULL,updated_at=now() WHERE id=$1",
				[row.id, branchIds.get(row.id!) ?? null, row.is_suspended === "t"]
			)
			const allowedRoutes: readonly string[] = user.isClientAdmin
				? COMPANY_ADMIN_APP_ROUTE_PATHS
				: row.role === "accountant"
					? ACCOUNTANT_APP_ROUTE_PATHS
					: CORE_APP_ROUTE_PATHS
			for (const grant of grants.rows.filter(grant => grant[grantUser] === row.id)) {
				const path = grant[grantRoute]
				if (path && allowedRoutes.includes(path))
					await client.query(
						"INSERT INTO user_page_access (user_id,route_path) VALUES ($1,$2) ON CONFLICT DO NOTHING",
						[row.id, path]
					)
			}
			await client.query("DELETE FROM sessions WHERE user_id=$1", [row.id])
		}
		report.state = "completed"
		await client.query(
			"INSERT INTO invoicing_seed_imports (source_sha256,source_name,manifest,completed_at) VALUES ($1,$2,$3,now())",
			[restorationKey, FORMAT, JSON.stringify(report)]
		)
		await client.query("COMMIT")
		saveReport(args.reportPath, report)
		return report
	} catch (error) {
		await client.query("ROLLBACK")
		throw error
	}
}
