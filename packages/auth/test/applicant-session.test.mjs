import assert from "node:assert/strict"
import test from "node:test"

import { projectWorkspaceSession } from "../dist/workspace-session.js"

const user = {
	id: "applicant",
	companyId: null,
	role: "accountant",
	isAdmin: false,
	emailVerified: true,
	restrictedRedirectPath: "/onboarding",
}
const session = { id: "test-session" }
const db = {
	execute: async () => [
		{
			activeCompanyId: null,
			effectiveCompanyId: null,
			homeCompanyId: null,
			homeRole: "accountant",
			homeIsAdmin: false,
			isSuspended: false,
			lockedAt: null,
		},
	],
}

test("an unverified applicant projects onboarding status without workspace authority", async () => {
	const projected = await projectWorkspaceSession(db, {
		user: { ...user, emailVerified: false },
		session,
	})
	assert.equal(projected.user.onboardingRequired, true)
	assert.equal(projected.user.companyId, null)
	assert.equal(projected.user.isAdmin, false)
})

test("verified applicants project the onboarding status without workspace authority", async () => {
	const projected = await projectWorkspaceSession(db, { user, session })
	assert.equal(projected.user.onboardingRequired, true)
	assert.equal(projected.user.companyId, null)
	assert.equal(projected.user.isAdmin, false)
	assert.equal(projected.user.restrictedRedirectPath, undefined)
})

test("existing accounts do not inherit the applicant verification requirement", async () => {
	const projected = await projectWorkspaceSession(db, {
		user: { ...user, emailVerified: false, restrictedRedirectPath: "/dashboard" },
		session,
	})
	assert.equal(projected.user.onboardingRequired, false)
})
