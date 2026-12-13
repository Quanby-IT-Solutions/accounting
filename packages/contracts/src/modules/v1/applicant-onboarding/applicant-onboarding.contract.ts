import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApplicantApplicationSchema,
	ApplicantApplicationVersionSchema,
	ApplicantDecisionSchema,
	ApplicantDetailsSchema,
	ApplicantReviewSummarySchema,
	ApplicantUserIdSchema,
} from "./applicant-onboarding.schema.js"

const versionInput = z.object({ version: ApplicantApplicationVersionSchema })
const reviewInput = z.object({ userId: ApplicantUserIdSchema })
const tags = ["Applicant onboarding"]

export const applicantOnboardingContract = {
	current: oc
		.route({ method: "GET", path: "/onboarding/application", tags })
		.output(ApplicantApplicationSchema.nullable()),
	save: oc
		.route({ method: "PUT", path: "/onboarding/application", tags })
		.input(versionInput.extend({ details: ApplicantDetailsSchema }))
		.output(ApplicantApplicationSchema),
	submit: oc
		.route({ method: "POST", path: "/onboarding/application/submit", tags })
		.input(versionInput.extend({ consent: z.literal(true) }))
		.output(ApplicantApplicationSchema),
	removeDocument: oc
		.route({ method: "DELETE", path: "/onboarding/application/documents/{documentId}", tags })
		.input(versionInput.extend({ documentId: z.uuid() }))
		.output(ApplicantApplicationSchema),
	listReview: oc
		.route({ method: "GET", path: "/onboarding/review", tags })
		.input(z.object({ cursor: ApplicantUserIdSchema.optional() }).optional())
		.output(
			z.object({
				items: z.array(ApplicantReviewSummarySchema),
				nextCursor: ApplicantUserIdSchema.nullable(),
			})
		),
	getReview: oc
		.route({ method: "GET", path: "/onboarding/review/{userId}", tags })
		.input(reviewInput)
		.output(ApplicantApplicationSchema),
	decide: oc
		.route({ method: "POST", path: "/onboarding/review/{userId}/decision", tags })
		.input(ApplicantDecisionSchema)
		.output(ApplicantApplicationSchema),
}
