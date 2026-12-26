import { ApplicantDetailsSchema } from "@repo/contracts/applicant-onboarding"

import { assertCanSubmitApplication } from "./applicant-onboarding-policy"
import { buildApplicantRevision } from "./applicant-revision"

const details = {
	legalName: "Sample applicant",
	tin: "123-456-789",
	rdo: "44",
	address: "Example address",
	contactName: "Example Contact",
	phone: "09000000000",
	taxpayerSize: "small",
}
const documents = ["bir-registration", "representative-id"] as const

describe("applicant store selection", () => {
	it("preserves an existing application without store fields and accepts explicit physical selection", () => {
		expect(assertCanSubmitApplication(details, documents, true)).toEqual(details)
		expect(
			assertCanSubmitApplication(
				{ ...details, physicalStore: true, onlineStore: false },
				documents,
				true
			)
		).toMatchObject({ physicalStore: true, onlineStore: false })
	})

	it("stores unchecked choices in a draft and requires at least one sales channel at submission", () => {
		const noStore = { ...details, physicalStore: false, onlineStore: false }
		expect(ApplicantDetailsSchema.parse(noStore)).toEqual(noStore)
		expect(() => assertCanSubmitApplication(noStore, documents, true)).toThrow(
			"Select at least one type of store."
		)
	})

	it.each([true, false])(
		"accepts an online store when physical store is %s using the existing business documents",
		physicalStore => {
			const application = { ...details, physicalStore, onlineStore: true }
			expect(assertCanSubmitApplication(application, documents, true)).toEqual(application)
			expect(() => assertCanSubmitApplication(application, ["representative-id"], true)).toThrow(
				"Upload the BIR Form 2303 and the representative's valid ID."
			)
		}
	)

	it("shows a changed store choice as a readable value in the review history", () => {
		const revision = buildApplicantRevision(
			{ reviewNote: null, corrections: [{ item: "physicalStore" }] },
			{ details: { physicalStore: true }, documents: [] },
			{ details: { physicalStore: false }, documents: [] }
		)
		expect(revision.changes).toEqual([
			{ item: "physicalStore", requested: true, changed: true, before: "Yes" },
		])
	})

	it("does not mark an older application's store defaults as newly changed", () => {
		const revision = buildApplicantRevision(
			{ reviewNote: null },
			{ details: {}, documents: [] },
			{ details: { physicalStore: true, onlineStore: false }, documents: [] }
		)
		expect(revision.changes).toEqual([])
	})
})
