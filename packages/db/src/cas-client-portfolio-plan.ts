import type { DumpTable } from "./pg-dump-copy.js"

export const CAS_PORTFOLIO_SOURCE_TABLES = new Set([
	"companies",
	"users",
	"audit_logs",
	"sales_invoice",
])

function records(source: Map<string, DumpTable>, table: string, fields: string[]) {
	const data = source.get(table)
	if (!data) throw new Error(`Missing portfolio table ${table}`)
	const indices = fields.map(field => {
		const index = data.columns.indexOf(field)
		if (index < 0) throw new Error(`Missing portfolio column ${table}.${field}`)
		return index
	})
	return data.rows.map(
		row =>
			Object.fromEntries(fields.map((field, i) => [field, row[indices[i]!] ?? null])) as Record<
				string,
				string | null
			>
	)
}

function required(value: string | null | undefined, label: string) {
	if (!value) throw new Error(`Missing ${label}`)
	return value
}

export function buildCasClientPortfolioPlan(
	source: Map<string, DumpTable>,
	firmIds: string[],
	unlinkedFirmId: string
) {
	const firms = new Set(firmIds)
	if (!firms.has(unlinkedFirmId) || firms.size !== firmIds.length)
		throw new Error("Invalid portfolio firms")
	const profiles = new Map<string, Record<string, string | null>>()
	for (const row of records(source, "companies", [
		"id",
		"legal_name",
		"trade_name",
		"tin",
		"managing_firm_company_id",
		"workspace_type",
		"created_by_id",
	])) {
		const id = required(row.id, "company ID")
		if (profiles.has(id)) throw new Error("Duplicate company ID")
		profiles.set(id, row)
	}
	const homes = new Map<string, string | null>()
	for (const row of records(source, "users", ["id", "company_id"])) {
		const id = required(row.id, "user ID")
		if (homes.has(id)) throw new Error("Duplicate user ID")
		homes.set(id, row.company_id ?? null)
	}
	const sales = new Map<string, number>(),
		invoiceIds = new Set<string>()
	for (const row of records(source, "sales_invoice", ["id", "company_id"])) {
		const id = required(row.id, "invoice ID"),
			seller = required(row.company_id, "invoice seller")
		if (invoiceIds.has(id) || !profiles.has(seller))
			throw new Error("Invalid invoice identity or seller")
		invoiceIds.add(id)
		sales.set(seller, (sales.get(seller) ?? 0) + 1)
	}
	for (const firm of firms)
		if (!sales.has(firm)) throw new Error("Portfolio firm must be a known seller")
	const origins = new Map<string, string>()
	for (const row of records(source, "audit_logs", [
		"company_id",
		"user_id",
		"action",
		"module",
		"entity_name",
		"entity_id",
		"activity",
		"new_values",
	])) {
		const company = row.entity_id
		if (
			!company ||
			row.company_id !== company ||
			!row.user_id ||
			row.user_id !== profiles.get(company)?.created_by_id ||
			row.action !== "create" ||
			row.module !== "client-workspaces" ||
			row.entity_name !== "Client workspace" ||
			row.activity !== "Created a separate client workspace" ||
			!row.new_values
		)
			continue
		const values = JSON.parse(row.new_values)
		if (
			values?.managingFirmCompanyId !== null ||
			typeof values.homeCompanyId !== "string" ||
			!values.homeCompanyId
		)
			continue
		if (origins.has(company) && origins.get(company) !== values.homeCompanyId)
			throw new Error("Conflicting creation audit origins")
		origins.set(company, values.homeCompanyId)
	}
	type Lineage = { path: string[]; reasons: string[]; firm: string | null }
	const lineage = new Map<string, Lineage>(),
		visiting = new Set<string>()
	function resolve(id: string): Lineage {
		const cached = lineage.get(id)
		if (cached) return cached
		if (visiting.has(id)) throw new Error(`Portfolio lineage cycle at ${id}`)
		const row = profiles.get(id)
		if (!row) throw new Error(`Unknown portfolio lineage company ${id}`)
		visiting.add(id)
		const manager = row.managing_firm_company_id,
			origin = origins.get(id),
			home = homes.get(row.created_by_id ?? "")
		if (manager && origin && manager !== origin)
			throw new Error(`Conflicting manager and creation audit at ${id}`)
		const parent = manager || origin || (home !== id ? home : null)
		let result: Lineage = { path: [id], reasons: [], firm: firms.has(id) ? id : null }
		if (parent) {
			const next = resolve(parent)
			if (firms.has(id) && next.firm !== id)
				throw new Error(`Conflicting portfolio firm lineage at ${id}`)
			result = {
				path: [id, ...next.path],
				reasons: [
					manager ? "explicit_manager" : origin ? "creation_audit" : "creator_home",
					...next.reasons,
				],
				firm: next.firm,
			}
		}
		visiting.delete(id)
		lineage.set(id, result)
		return result
	}
	for (const [id, row] of profiles) {
		const chosen = resolve(id),
			home = homes.get(row.created_by_id ?? "")
		if (home && home !== id && (row.managing_firm_company_id || origins.has(id))) {
			const other = resolve(home)
			if (other.firm && other.firm !== chosen.firm)
				throw new Error(`Conflicting creator affiliation at ${id}`)
		}
	}
	const totals: Record<string, { companies: number; invoices: number }> = Object.fromEntries(
		firmIds.map(firm => [firm, { companies: 0, invoices: 0 }])
	)
	const companies = [...sales]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([companyId, invoiceCount]) => {
			const row = profiles.get(companyId)!,
				original = resolve(companyId),
				firmId = original.firm ?? unlinkedFirmId
			const reasons = [...original.reasons]
			if (!original.firm) reasons.push("user_assigned_unlinked")
			totals[firmId]!.companies++
			totals[firmId]!.invoices += invoiceCount
			return {
				companyId,
				firmId,
				isFirm: firms.has(companyId),
				legalName: row.legal_name ?? "",
				tradeName: row.trade_name ?? "",
				tin: row.tin ?? "",
				sourceManagerId: row.managing_firm_company_id ?? null,
				sourceWorkspaceType: row.workspace_type ?? "",
				reason: reasons.join(" > ") || "firm",
				path: original.path,
				invoiceCount,
			}
		})
	return { companies, totals, invoiceCount: invoiceIds.size }
}
