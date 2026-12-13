import assert from "node:assert/strict"
import test from "node:test"

import { applicantOnboardingContract } from "../dist/modules/v1/applicant-onboarding/applicant-onboarding.contract.js"
import {
	ApplicantApplicationSchema,
	ApplicantDecisionSchema,
	ApplicantReviewSummarySchema,
	initialApplicantApplication,
} from "../dist/modules/v1/applicant-onboarding/applicant-onboarding.schema.js"

const googleUserId = "Ab3deFgHiJkLmNoPqRsTuVwXyZ012345"
const passwordUserId = "626d317e-85ad-4dfc-b6b6-fd18d490e2ae"
const application = {
	...initialApplicantApplication,
	email: "applicant@example.com",
	name: "Example Applicant",
	updatedAt: "2026-12-13T00:00:00.000Z",
	companyId: null,
}

test("onboarding applications and reviewer actions accept both account identifier formats", () => {
	const review = applicantOnboardingContract.getReview["~orpc"].inputSchema
	const reviewList = applicantOnboardingContract.listReview["~orpc"].inputSchema
	for (const userId of [passwordUserId, googleUserId]) {
		assert.equal(ApplicantApplicationSchema.parse({ ...application, userId }).userId, userId)
		assert.equal(
			ApplicantReviewSummarySchema.parse({ ...application, userId, legalName: "" }).userId,
			userId
		)
		assert.equal(
			ApplicantDecisionSchema.parse({ userId, version: 0, decision: "approve" }).userId,
			userId
		)
		assert.equal(review.parse({ userId }).userId, userId)
		assert.equal(reviewList.parse({ cursor: userId }).cursor, userId)
	}
})

test("onboarding rejects unsafe account IDs and requires a UUID for document deletion", () => {
	const review = applicantOnboardingContract.getReview["~orpc"].inputSchema
	const reviewList = applicantOnboardingContract.listReview["~orpc"].inputSchema
	const remove = applicantOnboardingContract.removeDocument["~orpc"].inputSchema
	for (const userId of ["short", `${googleUserId}\n`, `${googleUserId.slice(0, -1)}/`]) {
		assert.equal(review.safeParse({ userId }).success, false)
		assert.equal(reviewList.safeParse({ cursor: userId }).success, false)
	}
	assert.equal(remove.safeParse({ documentId: googleUserId, version: 0 }).success, false)
	assert.equal(remove.safeParse({ documentId: passwordUserId, version: 0 }).success, true)
})
