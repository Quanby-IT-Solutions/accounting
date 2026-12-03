import assert from "node:assert/strict"
import { test } from "node:test"

import {
	assertInvoicingDemoTarget,
	INVOICING_DEMO_COMPANIES as companies,
	demoBranchSeriesPrefix,
	INVOICING_DEMO_USERS as users,
} from "../dist/invoicing-demo-config.js"
import { seedInvoicingDemo } from "../dist/seed-invoicing.js"

test("invoicing seed refuses the old accounting database and ambiguous targets", () => {
	assert.doesNotThrow(() => assertInvoicingDemoTarget("invoicing"))
	for (const target of ["accounting_pos", "postgres", "", "invoicing_copy"])
		assert.throws(() => assertInvoicingDemoTarget(target), /no changes made/)
})

test("wrong connected database is rejected before transactions or credential delivery", async () => {
	let queries = 0
	const db = {
		execute: async () => {
			queries++
			return { rows: [{ database: "accounting_pos" }] }
		},
		transaction: () => {
			throw new Error("must not reach a write transaction")
		},
	}
	await assert.rejects(() => seedInvoicingDemo(db, "/invalid/not-created.json"), /no changes made/)
	assert.equal(queries, 1)
})

test("demo clients have independent owners and exactly one branch assignment per staff account", () => {
	assert.equal(users.length, 7)
	assert.equal(new Set(users.map(user => user.email)).size, 7)
	assert.equal(new Set(users.map(user => user.id)).size, 7)
	for (const company of companies.filter(company => company.key !== "platform")) {
		const members = users.filter(user => user.companyKey === company.key)
		assert.equal(members.filter(user => user.admin && user.branchIndex === null).length, 1)
		const staff = members.filter(user => !user.admin)
		assert.deepEqual(
			staff.map(user => user.branchIndex),
			[0, 1]
		)
		for (const user of staff) assert.ok(company.branches[user.branchIndex])
	}
	for (const user of users) assert.ok(user.email.endsWith(".example"))
})

test("demo branch invoice types have distinct printed namespaces from each other and head office", () => {
	const prefixes = ["sales_invoice", "service_invoice", "commercial_invoice"].flatMap(type =>
		[1, 2].map(branch => demoBranchSeriesPrefix(type, branch))
	)
	assert.equal(new Set(prefixes).size, prefixes.length)
	assert.ok(prefixes.every(prefix => prefix.length > 0 && prefix.length <= 20))
	assert.throws(() => demoBranchSeriesPrefix("unknown", 1))
	assert.throws(() => demoBranchSeriesPrefix("sales_invoice", 0))
})
