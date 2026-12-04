import assert from "node:assert/strict"
import test from "node:test"

import { buildCasClientPortfolioPlan } from "../src/cas-client-portfolio-plan.ts"

function fixture() {
	const table = (columns, rows) => ({ columns: columns.split(" "), rows })
	const companies = [
		["K", null, null],
		["Q", null, null],
		["via", null, "creator"],
		["child", "via", null],
		["fallback", null, "owner"],
		["isolated", null, null],
	].map(([id, manager, creator]) => [id, id, id, id, manager, "company", creator])
	return new Map([
		[
			"companies",
			table(
				"id legal_name trade_name tin managing_firm_company_id workspace_type created_by_id",
				companies
			),
		],
		[
			"users",
			table("id company_id", [
				["owner", "K"],
				["creator", "via"],
			]),
		],
		[
			"sales_invoice",
			table(
				"id company_id",
				["K", "Q", "child", "child", "fallback", "isolated"].map((id, i) => [String(i), id])
			),
		],
		[
			"audit_logs",
			table("company_id user_id action module entity_name entity_id activity new_values", [
				[
					"via",
					"creator",
					"create",
					"client-workspaces",
					"Client workspace",
					"via",
					"Created a separate client workspace",
					JSON.stringify({ homeCompanyId: "K", managingFirmCompanyId: null }),
				],
			]),
		],
	])
}
const plan = source => buildCasClientPortfolioPlan(source, ["K", "Q"], "Q")
test("nested creation lineage, creator affiliation and manual assignment retain original sellers", () => {
	const source = fixture(),
		before = structuredClone(source),
		result = plan(source)
	assert.deepEqual(source, before)
	assert.equal(result.invoiceCount, 6)
	assert.deepEqual(result.totals, {
		K: { companies: 3, invoices: 4 },
		Q: { companies: 2, invoices: 2 },
	})
	const child = result.companies.find(c => c.companyId === "child")
	assert.deepEqual(child.path, ["child", "via", "K"])
	assert.equal(child.invoiceCount, 2)
	assert.equal(result.companies.find(c => c.companyId === "isolated").firmId, "Q")
})
test("every creation marker is necessary", () => {
	for (const [i, value] of [
		[0, "Q"],
		[1, "other"],
		[2, "update"],
		[3, "other"],
		[4, "other"],
		[5, "Q"],
		[6, "other"],
		[7, '{"homeCompanyId":"K"}'],
		[7, '{"homeCompanyId":"K","managingFirmCompanyId":"K"}'],
	]) {
		const source = fixture()
		source.get("audit_logs").rows[0][i] = value
		assert.equal(plan(source).companies.find(c => c.companyId === "child").firmId, "Q")
	}
})
test("conflicting origins, cyclic lineage and missing roots reject", () => {
	const conflict = fixture()
	conflict.get("companies").rows[2][4] = "Q"
	assert.throws(() => plan(conflict), /conflict/i)
	const cycle = fixture()
	cycle.get("companies").rows[2][4] = "child"
	cycle.get("audit_logs").rows = []
	assert.throws(() => plan(cycle), /cycle/i)
	assert.throws(() => buildCasClientPortfolioPlan(fixture(), ["K", "missing"], "K"), /firm/i)
})
