import { randomUUID } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import { sql } from "drizzle-orm"

import { createDBClient } from "../src/client.js"
import { accounts, users } from "../src/schema.js"

if (process.env.DATABASE_URL !== "postgresql://localhost/accounting_astra_qa_20260916")
	throw new Error("QA database required")
const db = createDBClient()
const base = "http://localhost:3100/api/v1"
const password = "password123"
try {
	const fixtures = []
	for (let i = 0; i < 2; i++) {
		const id = randomUUID(),
			email = `marker-${id}@example.test`
		await db
			.insert(users)
			.values({
				id,
				email,
				name: "Company isolation QA",
				role: "super_administrator",
				userType: "SuperAdmin",
				isAdmin: true,
				emailVerified: true,
				mustChangePassword: false,
			})
		await db
			.insert(accounts)
			.values({
				id: randomUUID(),
				userId: id,
				accountId: id,
				providerId: "credential",
				password: await hashPassword(password),
			})
		const login = await fetch(base + "/auth/sign-in/email", {
			method: "POST",
			headers: { "Content-Type": "application/json", "Origin": "http://localhost:3101" },
			body: JSON.stringify({ email, password }),
		})
		if (!login.ok) throw new Error("Login failed")
		const cookie = login.headers
			.getSetCookie()
			.map(x => x.split(";")[0])
			.join("; ")
		async function api(path: string, method = "GET", data?: unknown) {
			const r = await fetch(base + path, {
				method,
				headers: { "Cookie": cookie, "Content-Type": "application/json" },
				body: data ? JSON.stringify(data) : undefined,
			})
			const body = await r.json()
			if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(body)}`)
			return body
		}
		const profile = await api("/setup/save-step", "POST", {
			step: "company",
			draft: {
				legalName: `Isolation ${id}`,
				tradeName: "Isolation QA",
				tin: String(Date.now()) + i,
			},
		})
		await Promise.all(
			Array.from({ length: 5 }, () =>
				api("/setup/initialize-records", "POST", { module: "accounts" })
			)
		)
		await Promise.all(
			Array.from({ length: 5 }, () => api("/setup/initialize-records", "POST", { module: "tax" }))
		)
		fixtures.push({ api, companyId: profile.companyId })
	}
	const [a, b] = fixtures
	for (const [module, key] of [
		["tax", "tax-configuration"],
		["accounts", "chart-of-accounts"],
	]) {
		const { records } = await a!.api("/setup/module-records?module=" + key)
		for (const row of records) await a!.api(`/setup/records/${module}/${row.id}`, "DELETE")
	}
	await db.execute(
		sql`UPDATE setup_checklist SET chart_of_accounts_completed=false,tax_configuration_completed=false WHERE company_id=${a!.companyId}`
	)
	for (let i = 0; i < 3; i++)
		for (const module of ["accounts", "tax"])
			await a!.api("/setup/initialize-records", "POST", { module })
	await a!.api("/setup/save-step", "POST", { step: "accounts", draft: {} })
	await a!.api("/setup/save-step", "POST", { step: "tax", draft: {} })
	for (const key of ["chart-of-accounts", "tax-configuration"]) {
		const own = (await a!.api("/setup/module-records?module=" + key)).records
		const other = (await b!.api("/setup/module-records?module=" + key)).records
		if (own.length !== 0 || other.length === 0)
			throw new Error("Company persistence/isolation failed")
		console.log(key, "deleted company:", own.length, "other company:", other.length)
	}
	console.log(
		"Concurrent initialization, delete-all, checklist reset, revisit, save, and company isolation passed"
	)
} finally {
	await db.$client.end()
}
