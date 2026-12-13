import assert from "node:assert/strict"
import test from "node:test"

import {
	ApplicantDetailsSchema,
	ApplicantSubmissionDetailsSchema,
} from "../dist/modules/v1/applicant-onboarding/applicant-onboarding.schema.js"

const businessDetails = {
	legalName: "Example Business",
	tin: "123-456-789",
	rdo: "039",
	address: "Quezon City",
	contactName: "Example Owner",
	phone: "09000000000",
	taxpayerSize: "Small",
}

test("applicant submission needs neither branch count nor invoicing system details", () => {
	assert.deepEqual(ApplicantSubmissionDetailsSchema.parse(businessDetails), businessDetails)
})

test("legacy draft fields stay readable without blocking a new submission", () => {
	const draft = { ...businessDetails, branchCount: "other", system: "", systemVersion: "2019.2" }
	assert.deepEqual(ApplicantDetailsSchema.parse(draft), draft)
	assert.deepEqual(ApplicantSubmissionDetailsSchema.parse(draft), draft)
})
