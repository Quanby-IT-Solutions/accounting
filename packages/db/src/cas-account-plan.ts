import type { DumpTable } from "./pg-dump-copy.js"

export type CasAccountRow = Record<string, string | null>
export type CasAccountPlan = {
	companies: CasAccountRow[]
	branches: CasAccountRow[]
	users: {
		source: CasAccountRow
		credential: CasAccountRow
		companyId: string
		sourceBranchId: string | null
		isClientAdmin: boolean
	}[]
	issues: string[]
}

export const CAS_ACCOUNT_SOURCE_TABLES = [
	"companies",
	"branches",
	"users",
	"accounts",
	"two_factors",
] as const

/** Plan only explicit home-company identities; membership and email resemblance confer no access. */
export function buildCasAccountPlan(
	source: Map<string, DumpTable>,
	companyIds: string[]
): CasAccountPlan {
	if (
		!companyIds.length ||
		companyIds.some(id => !id || id !== id.trim()) ||
		new Set(companyIds).size !== companyIds.length
	)
		throw new Error("INVALID_COMPANY_SELECTION")
	const selection = new Set(companyIds)
	function rows(name: string, required: string[]): CasAccountRow[] {
		const table = source.get(name)
		if (!table) throw new Error(`MISSING_SOURCE_TABLE:${name}`)
		if (
			new Set(table.columns).size !== table.columns.length ||
			required.some(column => !table.columns.includes(column)) ||
			table.rows.some(row => row.length !== table.columns.length)
		)
			throw new Error(`INVALID_SOURCE_TABLE:${name}`)
		return table.rows.map(row =>
			Object.fromEntries(table.columns.map((column, index) => [column, row[index] ?? null]))
		)
	}
	function unique(entries: CasAccountRow[], field: string, label: string) {
		const values = entries.map(row => row[field])
		if (values.some(value => !value) || new Set(values).size !== values.length)
			throw new Error(`DUPLICATE_OR_MISSING_SOURCE_IDENTITY:${label}`)
	}
	const companies = rows("companies", ["id", "legal_name", "trade_name"]).filter(row =>
		selection.has(row.id!)
	)
	unique(companies, "id", "companies")
	if (companies.length !== companyIds.length) throw new Error("UNKNOWN_COMPANY_SELECTION")
	const branches = rows("branches", ["id", "company_id", "code", "is_active", "status"]).filter(
		row => selection.has(row.company_id!)
	)
	unique(branches, "id", "branches")
	const users = rows("users", [
		"id",
		"company_id",
		"branch_id",
		"email",
		"role",
		"isAdmin",
		"two_factor_enabled",
		"is_suspended",
		"locked_at",
		"must_change_password",
	]).filter(row => selection.has(row.company_id!))
	unique(users, "id", "users")
	unique(users, "email", "user_email")
	const accounts = rows("accounts", ["user_id", "account_id", "provider_id", "password"])
	const twoFactors = rows("two_factors", ["user_id"])
	const issues: string[] = []
	const active = (branch: CasAccountRow) => branch.status === "active" && branch.is_active === "t"
	const plannedUsers = users.map(user => {
		if (
			!["super_administrator", "accountant"].includes(user.role!) ||
			["isAdmin", "two_factor_enabled", "is_suspended", "must_change_password"].some(
				field => !["t", "f"].includes(user[field]!)
			)
		)
			throw new Error("INVALID_SOURCE_USER_SECURITY")
		if (user.two_factor_enabled === "t" || twoFactors.some(row => row.user_id === user.id))
			throw new Error("SOURCE_MFA_REQUIRES_SEPARATE_RESTORATION")
		const credentials = accounts.filter(
			row => row.user_id === user.id && row.provider_id === "credential"
		)
		const credential = credentials[0]
		if (
			credentials.length !== 1 ||
			!credential ||
			credential.account_id !== user.id ||
			!/^([a-f0-9]{32}):([a-f0-9]{128})$/i.test(credential.password ?? "")
		)
			throw new Error("INVALID_SOURCE_CREDENTIAL")
		const companyId = user.company_id!
		const isClientAdmin = user.isAdmin === "t"
		let sourceBranchId: string | null = null
		if (!isClientAdmin) {
			if (user.branch_id !== null) {
				const assigned = branches.find(branch => branch.id === user.branch_id)
				if (!assigned || assigned.company_id !== companyId || !active(assigned))
					throw new Error("INVALID_STAFF_BRANCH")
				sourceBranchId = assigned.id!
			} else {
				const owned = branches.filter(branch => branch.company_id === companyId && active(branch))
				const explicit = owned.filter(branch => branch.is_head_office === "t")
				const headOffices = explicit.length
					? explicit
					: owned.filter(branch => /^(?:HO|0+)$/i.test(branch.code ?? ""))
				if (headOffices.length !== 1) throw new Error("AMBIGUOUS_OR_MISSING_ACTIVE_HEAD_OFFICE")
				sourceBranchId = headOffices[0]!.id!
			}
		}
		if (user.is_suspended === "t") issues.push(`SOURCE_SUSPENSION_PRESERVED:${user.id}`)
		if (user.locked_at) issues.push(`SOURCE_LOCK_PRESERVED:${user.id}`)
		if (user.must_change_password === "t")
			issues.push(`SOURCE_PASSWORD_CHANGE_PRESERVED:${user.id}`)
		return { source: user, credential, companyId, sourceBranchId, isClientAdmin }
	})
	return { companies, branches, users: plannedUsers, issues }
}
