import assert from "node:assert/strict"
import { test } from "node:test"

import { buildCasAccountPlan } from "../dist/cas-account-plan.js"

const hash = `${"a".repeat(32)}:${"b".repeat(128)}`
const table = rows => ({ columns: Object.keys(rows[0] ?? {}), rows: rows.map(Object.values) })
const user = (id, company, changes = {}) => ({
	id,
	company_id: company,
	branch_id: null,
	email: `${id}@example.invalid`,
	role: "accountant",
	isAdmin: "f",
	two_factor_enabled: "f",
	is_suspended: "f",
	locked_at: null,
	must_change_password: "f",
	...changes,
})
const branch = (id, company, changes = {}) => ({
	id,
	company_id: company,
	code: "HO",
	is_head_office: "t",
	is_active: "t",
	status: "active",
	...changes,
})
function fixture() {
	const users = [
		user("admin-a", "a", { role: "super_administrator", isAdmin: "t", branch_id: "1" }),
		user("accountant-admin", "a", { isAdmin: "t" }),
		user("staff-a", "a", { is_suspended: "t", locked_at: "2026-12-01", must_change_password: "t" }),
		user("staff-b", "b"),
		user("unbound", null),
	]
	return new Map([
		[
			"companies",
			table([
				{ id: "a", legal_name: "A", trade_name: "A Trade" },
				{ id: "b", legal_name: "B", trade_name: null },
			]),
		],
		["branches", table([branch("1", "a"), branch("2", "b")])],
		["users", table(users)],
		[
			"accounts",
			table(
				users.map(x => ({
					id: `${x.id}-credential`,
					user_id: x.id,
					account_id: x.id,
					provider_id: "credential",
					password: hash,
				}))
			),
		],
		["two_factors", { columns: ["user_id"], rows: [] }],
		[
			"company_workspace_memberships",
			table([{ company_id: "a", user_id: "staff-b", role: "administrator" }]),
		],
	])
}
const change = (source, name, row, column, value) => {
	source.get(name).rows[row][source.get(name).columns.indexOf(column)] = value
}

test("restores only direct home-company users and treats source admin flags faithfully", () => {
	const source = fixture()
	const before = structuredClone(source)
	const plan = buildCasAccountPlan(source, ["a"])
	assert.deepEqual(
		plan.companies.map(x => x.id),
		["a"]
	)
	assert.deepEqual(
		plan.branches.map(x => x.id),
		["1"]
	)
	assert.deepEqual(
		plan.users.map(x => x.source.id),
		["admin-a", "accountant-admin", "staff-a"]
	)
	assert.deepEqual(
		plan.users.map(x => [x.isClientAdmin, x.sourceBranchId]),
		[
			[true, null],
			[true, null],
			[false, "1"],
		]
	)
	assert.equal(plan.users[1].source.role, "accountant")
	assert.equal(plan.users[2].source.is_suspended, "t")
	assert.equal(plan.users[2].source.locked_at, "2026-12-01")
	assert.equal(plan.users[2].source.must_change_password, "t")
	assert.equal(plan.users[2].credential.password, hash)
	assert.deepEqual(source, before)
})

test("requires nonempty exact unique source company selections", () => {
	for (const ids of [[], ["a", "a"], ["missing"], ["a", "missing"], [""]])
		assert.throws(() => buildCasAccountPlan(fixture(), ids), /COMPANY_SELECTION/)
})

test("rejects cross-company, inactive and missing explicit staff branches", () => {
	for (const id of ["2", "99"]) {
		const source = fixture()
		change(source, "users", 2, "branch_id", id)
		assert.throws(() => buildCasAccountPlan(source, ["a"]), /STAFF_BRANCH/)
	}
	for (const [column, value] of [
		["status", "archived"],
		["is_active", "f"],
	]) {
		const source = fixture()
		change(source, "users", 2, "branch_id", "1")
		change(source, "branches", 0, column, value)
		assert.throws(() => buildCasAccountPlan(source, ["a"]), /STAFF_BRANCH/)
	}
})

test("requires exactly one active head office for unassigned staff", () => {
	const source = fixture()
	source.get("branches").rows.push([...source.get("branches").rows[0]])
	change(source, "branches", 2, "id", "3")
	assert.throws(() => buildCasAccountPlan(source, ["a"]), /HEAD_OFFICE/)
	const missing = fixture()
	change(missing, "branches", 0, "status", "draft")
	assert.throws(() => buildCasAccountPlan(missing, ["a"]), /HEAD_OFFICE/)
})

test("uses explicit head office ahead of a branch with a legacy zero code", () => {
	const source = fixture()
	const row = [...source.get("branches").rows[0]]
	source.get("branches").rows.push(row)
	change(source, "branches", 2, "id", "3")
	change(source, "branches", 2, "is_head_office", "f")
	change(source, "branches", 2, "code", "00000")
	assert.equal(buildCasAccountPlan(source, ["a"]).users[2].sourceBranchId, "1")
	change(source, "branches", 0, "is_head_office", "f")
	change(source, "branches", 0, "code", "BR1")
	assert.equal(buildCasAccountPlan(source, ["a"]).users[2].sourceBranchId, "3")
})

test("refuses enabled or residual MFA instead of disabling enrollments", () => {
	const enabled = fixture()
	change(enabled, "users", 0, "two_factor_enabled", "t")
	assert.throws(() => buildCasAccountPlan(enabled, ["a"]), /MFA/)
	const residual = fixture()
	residual.get("two_factors").rows.push(["staff-a"])
	assert.throws(() => buildCasAccountPlan(residual, ["a"]), /MFA/)
	const unrelated = fixture()
	unrelated.get("two_factors").rows.push(["staff-b"])
	assert.equal(buildCasAccountPlan(unrelated, ["a"]).users.length, 3)
})

test("requires one owned compatible credential without accepting OAuth or malformed hashes", () => {
	for (const [column, value] of [
		["account_id", "staff-b"],
		["provider_id", "google"],
		["password", null],
		["password", "$2b$not-supported"],
		["password", `${"a".repeat(31)}:${"b".repeat(128)}`],
	]) {
		const source = fixture()
		change(source, "accounts", 0, column, value)
		assert.throws(() => buildCasAccountPlan(source, ["a"]), /CREDENTIAL/)
	}
	const duplicate = fixture()
	duplicate.get("accounts").rows.push([...duplicate.get("accounts").rows[0]])
	assert.throws(() => buildCasAccountPlan(duplicate, ["a"]), /CREDENTIAL/)
})

test("fails closed for missing columns, duplicate identity rows and invalid role/flags", () => {
	const missing = fixture()
	missing.delete("two_factors")
	assert.throws(() => buildCasAccountPlan(missing, ["a"]), /SOURCE_TABLE/)
	const duplicate = fixture()
	duplicate.get("users").rows.push([...duplicate.get("users").rows[0]])
	assert.throws(() => buildCasAccountPlan(duplicate, ["a"]), /DUPLICATE/)
	for (const [column, value] of [
		["role", "owner"],
		["isAdmin", null],
		["is_suspended", "yes"],
	]) {
		const source = fixture()
		change(source, "users", 0, column, value)
		assert.throws(() => buildCasAccountPlan(source, ["a"]), /SOURCE_USER/)
	}
})
