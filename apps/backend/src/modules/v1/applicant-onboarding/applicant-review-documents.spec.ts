import { NotFoundException } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import type { S3Service } from "../../s3/s3.service"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/onboarding-administration", () => ({
	assertOnboardingAdministrator: jest.fn(),
}))
jest.mock("../../s3/s3.service", () => ({ S3Service: class {} }))

const applicantId = "62c93831-3dfb-4adc-a7bc-0415ca40fa58"
const reviewerId = "d73b1038-5c47-4411-b160-cc5eef4b21d9"
const documentId = "fea5a747-f47c-4c31-b363-eb739ad32842"
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
const document = {
	id: documentId,
	kind: "bir-registration",
	name: "Correction.jpg",
	size: jpeg.length,
	mimeType: "image/jpeg",
}

function fixture(status: "changes_requested" | "submitted") {
	const now = new Date("2026-12-12T05:00:00Z")
	const row = {
		userId: applicantId,
		email: "applicant@example.test",
		name: "Applicant",
		companyId: null,
		emailVerified: true,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
		updatedAt: now,
		payload: {
			status,
			version: 4,
			details: {},
			documents: [document],
			reviewNote: "Update the registration certificate.",
			submittedAt: now.toISOString(),
		},
	}
	const database = {
		select: () => ({
			from: () => ({
				innerJoin: () => ({
					where: () => ({
						limit: async () => [row],
					}),
				}),
			}),
		}),
	}
	jest
		.mocked(createDBClient)
		.mockReturnValue(database as unknown as ReturnType<typeof createDBClient>)
	const storage = { getFile: jest.fn(async () => jpeg) }
	return {
		service: new ApplicantOnboardingService(storage as unknown as S3Service),
		storage,
	}
}

it("lets the applicant edit correction attachments privately until resubmitting", async () => {
	const { service, storage } = fixture("changes_requested")
	await expect(service.getReview(reviewerId, applicantId)).resolves.toMatchObject({
		status: "changes_requested",
		reviewNote: "Update the registration certificate.",
		documents: [],
	})
	await expect(service.download(reviewerId, applicantId, documentId)).rejects.toThrow(
		NotFoundException
	)
	expect(assertOnboardingAdministrator).toHaveBeenCalledWith(reviewerId)
	expect(storage.getFile).not.toHaveBeenCalled()
	await expect(service.current(applicantId)).resolves.toMatchObject({ documents: [document] })
	await expect(service.download(applicantId, applicantId, documentId)).resolves.toMatchObject({
		bytes: jpeg,
	})
})

it("lets the reviewer open documents after the application is submitted again", async () => {
	const { service } = fixture("submitted")
	await expect(service.getReview(reviewerId, applicantId)).resolves.toMatchObject({
		status: "submitted",
		documents: [document],
	})
	await expect(service.download(reviewerId, applicantId, documentId)).resolves.toMatchObject({
		bytes: jpeg,
	})
})
