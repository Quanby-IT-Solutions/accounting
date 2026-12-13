import assert from "node:assert/strict"
import test from "node:test"

import { logBody } from "../dist/redaction.js"

test("registration codes, private application details, and review notes stay out of request logs", () => {
	const sensitive = {
		code: "123456",
		details: { contactName: "Example applicant", notes: "private" },
	}
	for (const path of [
		"/api/v1/registration",
		"/api/v1/registration/verify",
		"/API/v1/Registration/Verify",
		"/api/v1/registration/resend",
		"/api/v1/onboarding/application",
		"/api/v1/onboarding/application/documents",
		"/api/v1/onboarding/review/example/decision",
	]) {
		assert.equal(logBody(path, sensitive), undefined)
	}
})
