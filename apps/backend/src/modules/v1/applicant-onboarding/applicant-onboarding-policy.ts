import { BadRequestException, ConflictException } from "@nestjs/common"

import {
	APPLICANT_REQUIRED_DOCUMENTS,
	ApplicantSubmissionDetailsSchema,
	type ApplicantDetails,
	type ApplicantDocumentKind,
	type ApplicantStatus,
} from "@repo/contracts/applicant-onboarding"

export function assertApplicantVersion(current: number, expected: number) {
	if (current !== expected)
		throw new ConflictException("This application changed. Refresh before trying again.")
}

export function assertEditableApplication(status: ApplicantStatus) {
	if (status !== "draft" && status !== "changes_requested")
		throw new ConflictException("This application is no longer editable.")
}

export function assertCanSubmitApplication(
	details: ApplicantDetails,
	documentKinds: readonly ApplicantDocumentKind[],
	consent: boolean
) {
	if (!consent) throw new BadRequestException("Confirm the privacy notice before submitting.")
	const values = ApplicantSubmissionDetailsSchema.safeParse(details)
	if (!values.success)
		throw new BadRequestException("Complete the required business and contact details.")
	if (values.data.physicalStore === false && !values.data.onlineStore)
		throw new BadRequestException("Select at least one type of store.")
	if (APPLICANT_REQUIRED_DOCUMENTS.some(kind => !documentKinds.includes(kind)))
		throw new BadRequestException("Upload the BIR Form 2303 and the representative's valid ID.")
	return values.data
}

export function normalizedApplicantTin(value: string) {
	if (!/^(?:[0-9]{9}|[0-9]{3}-[0-9]{3}-[0-9]{3})$/.test(value))
		throw new BadRequestException("Enter a valid nine-digit TIN.")
	return value.replaceAll("-", "")
}
