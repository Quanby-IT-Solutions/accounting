import assert from "node:assert/strict"
import test from "node:test"
import { getTableName } from "drizzle-orm"

import { accounts, sessions, users } from "@repo/db/schema"

import { prepareGoogleAccountLink } from "../dist/google-account-linking.js"

const staff = {
	emailVerified: false,
	companyId: "company",
	restrictedRedirectPath: "/dashboard",
	isSuspended: false,
	lockedAt: null,
	twoFactorEnabled: false,
}

async function link(user, application = false) {
	const results = [user ? [user] : [], application ? [{ collectionKey: "user" }] : []]
	const writes = []
	const query = {
		from: () => query,
		where: () => query,
		for: async () => results.shift(),
		limit: async () => results.shift(),
	}
	const tx = {
		select: () => query,
		update: table => ({
			set: values => ({
				where: async () => writes.push([getTableName(table), values.emailVerified]),
			}),
		}),
		delete: table => ({ where: async () => writes.push([getTableName(table), "deleted"]) }),
	}
	const refusal = await prepareGoogleAccountLink({ transaction: run => run(tx) }, "user")
	return { refusal, writes }
}

const takenOver = {
	refusal: null,
	writes: [
		[getTableName(users), true],
		[getTableName(accounts), "deleted"],
		[getTableName(sessions), "deleted"],
	],
}

test("administrator-provisioned and verified accounts link without losing their password", async () => {
	assert.deepEqual(await link(staff), { refusal: null, writes: [] })
	const verified = { ...staff, emailVerified: true, restrictedRedirectPath: "/onboarding" }
	assert.deepEqual(await link(verified), { refusal: null, writes: [] })
})

test("an unverified public sign-up links only after its password and sessions are removed", async () => {
	assert.deepEqual(await link({ ...staff, restrictedRedirectPath: "/onboarding" }), takenOver)
	assert.deepEqual(await link(staff, true), takenOver)
	assert.deepEqual(await link({ ...staff, companyId: null }), takenOver)
})

test("missing, suspended, locked and two-factor accounts are refused and unchanged", async () => {
	const applicant = { ...staff, restrictedRedirectPath: "/onboarding" }
	for (const [user, refusal] of [
		[null, "account_not_linked"],
		[{ ...applicant, isSuspended: true }, "account_suspended"],
		[{ ...applicant, lockedAt: new Date() }, "account_locked"],
		[{ ...applicant, twoFactorEnabled: true }, "two_factor_required"],
	])
		assert.deepEqual(await link(user), { refusal, writes: [] })
})
