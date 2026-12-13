import assert from "node:assert/strict"
import test from "node:test"

import { projectWorkspaceSession } from "../dist/workspace-session.js"

const reviewer = {
	id: "510d591d-e694-457f-823f-09d7336e7119",
	email: "google-reviewer@example.test",
	companyId: null,
	role: "accountant",
	isAdmin: false,
	emailVerified: true,
	restrictedRedirectPath: "/onboarding",
}
const otherId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"
const identity = `${reviewer.id}:${reviewer.email}`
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

function configure(t, reviewerList, designation) {
	const previous = process.env
	process.env = { ...previous, PLATFORM_ADMIN_USER_IDS: reviewer.id }
	delete process.env.ONBOARDING_GOOGLE_REVIEWER_IDENTITY
	delete process.env.ONBOARDING_ADMIN_USER_IDS
	if (reviewerList !== undefined) process.env.ONBOARDING_ADMIN_USER_IDS = reviewerList
	if (designation !== undefined) process.env.ONBOARDING_GOOGLE_REVIEWER_IDENTITY = designation
	t.after(() => {
		process.env = previous
	})
}

function project(user) {
	return projectWorkspaceSession(db, { user, session: { id: "test-session" } })
}

test("projects the designated verified Google applicant as a review-only account", async t => {
	configure(t, `${otherId}, ${reviewer.id}`, identity)
	const { user, session } = await project(reviewer)

	assert.equal(user.onboardingRequired, false)
	assert.equal(user.isOnboardingAdmin, true)
	assert.equal(user.canReviewOnboarding, true)
	assert.equal(user.isPlatformAdmin, false)
	assert.equal(user.isAdmin, false)
	assert.equal(user.companyId, null)
	assert.equal(session.activeCompanyId, null)
})

for (const [label, user, reviewerList, designation] of [
	["missing designation", reviewer, reviewer.id, undefined],
	["designation without reviewer grant", reviewer, otherId, identity],
	["designation with only a platform grant", reviewer, undefined, identity],
	["different user ID", { ...reviewer, id: otherId }, otherId, identity],
	["different email", { ...reviewer, email: "other@example.test" }, reviewer.id, identity],
	["unverified email", { ...reviewer, emailVerified: false }, reviewer.id, identity],
	["company assignment", { ...reviewer, companyId: "some-company" }, reviewer.id, identity],
]) {
	test(`keeps the applicant restrictions with ${label}`, async t => {
		configure(t, reviewerList, designation)
		const { user: projected } = await project(user)

		assert.equal(projected.onboardingRequired, true)
		assert.equal(projected.isOnboardingAdmin, false)
		assert.equal(projected.canReviewOnboarding, false)
		assert.equal(projected.isPlatformAdmin, false)
	})
}
