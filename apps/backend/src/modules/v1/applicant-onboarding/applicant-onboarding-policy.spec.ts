import { BadRequestException, ConflictException } from "@nestjs/common"

import {
	assertApplicantVersion,
	assertCanSubmitApplication,
	assertEditableApplication,
	normalizedApplicantTin,
} from "./applicant-onboarding-policy"

const details = {
	legalName: "Sample applicant",
	tin: "123-456-789",
	rdo: "44",
	address: "Example address",
	contactName: "Example Contact",
	phone: "09000000000",
	taxpayerSize: "small",
	system: "other",
}

describe("applicant onboarding policy", () => {
	it("rejects draft changes when an application is submitted or approved", () => {
		expect(() => assertEditableApplication("submitted")).toThrow(ConflictException)
		expect(() => assertEditableApplication("approved")).toThrow(ConflictException)
		expect(() => assertEditableApplication("draft")).not.toThrow()
		expect(() => assertEditableApplication("changes_requested")).not.toThrow()
	})

	it("requires both evidence categories, required details, and consent before review", () => {
		const kinds = ["bir-registration", "representative-id"] as const
		expect(() => assertCanSubmitApplication(details, kinds, true)).not.toThrow()
		expect(() => assertCanSubmitApplication(details, kinds.slice(0, 1), true)).toThrow(
			BadRequestException
		)
		expect(() => assertCanSubmitApplication({}, kinds, true)).toThrow(BadRequestException)
		expect(() => assertCanSubmitApplication(details, kinds, false)).toThrow(BadRequestException)
	})

	it("normalizes formatted TINs without removing unrecognized text", () => {
		expect(normalizedApplicantTin("123-456-789")).toBe("123456789")
		expect(() => normalizedApplicantTin("123-456-789!")).toThrow(BadRequestException)
	})

	it("fails closed when a browser uses an outdated revision", () => {
		expect(() => assertApplicantVersion(4, 3)).toThrow(ConflictException)
		expect(() => assertApplicantVersion(4, 4)).not.toThrow()
	})
})
