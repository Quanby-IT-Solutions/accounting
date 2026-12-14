import assert from "node:assert/strict"
import test from "node:test"

import { resolveWorkspaceAccess } from "../dist/workspace-access.js"

const account = {
	userId: "owner-role-test",
	sessionId: "owner-role-session",
	homeCompanyId: "standalone-company",
	homeRole: "super_administrator",
	homeIsAdmin: true,
}

function homeCompany(overrides) {
	return {
		execute: async () => ({
			rows: [
				{
					effectiveCompanyId: account.homeCompanyId,
					homeCompanyId: account.homeCompanyId,
					homeId: account.homeCompanyId,
					homeRole: account.homeRole,
					homeIsAdmin: account.homeIsAdmin,
					homeStatus: "active",
					targetId: account.homeCompanyId,
					targetType: "business",
					targetFirmId: null,
					targetCreatedById: account.userId,
					...overrides,
				},
			],
		}),
	}
}

test("the creator of their active standalone business is identified as its owner", async () => {
	const result = await resolveWorkspaceAccess(homeCompany(), account)
	assert.equal(result.isBusinessOwner, true)
})

test("tenant administrators and managed business creators do not receive the standalone owner label", async () => {
	for (const override of [
		{ targetCreatedById: "another-user" },
		{ targetFirmId: "managing-firm" },
		{ targetType: "accounting_firm" },
	]) {
		const result = await resolveWorkspaceAccess(homeCompany(override), account)
		assert.equal(result.isAdmin, true)
		assert.notEqual(result.isBusinessOwner, true)
	}
})
