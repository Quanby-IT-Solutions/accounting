import { ApplicantApplicationSchema } from "@repo/contracts/applicant-onboarding"
import { createDBClient } from "@repo/db/client"

import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import type { S3Service } from "../../s3/s3.service"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"
import { buildApplicantRevision } from "./applicant-revision"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/onboarding-administration", () => ({
	assertOnboardingAdministrator: jest.fn(),
}))
jest.mock("../../s3/s3.service", () => ({ S3Service: class {} }))

const file = (id: string, kind: "bir-registration" | "representative-id") => ({
	id,
	kind,
	name: "file.jpg",
	size: 4,
	mimeType: "image/jpeg" as const,
})
const before = {
	details: { tin: "093-201-512", address: "Old address", categories: ["A", "B"] },
	documents: [file("doc-1", "bir-registration"), file("doc-2", "representative-id")],
}

describe("what an applicant changed after a correction request", () => {
	it("pairs each requested item with the outcome and the earlier value", () => {
		const revision = buildApplicantRevision(
			{
				reviewNote: "Please hurry.",
				corrections: [
					{ item: "bir-registration", remark: "Blurry" },
					{ item: "address" },
					{ item: "tin", remark: "Give a valid TIN" },
				],
			},
			before,
			{
				details: { ...before.details, tin: "093-201-511" },
				documents: [file("doc-3", "bir-registration"), file("doc-2", "representative-id")],
			}
		)
		expect(revision).toEqual({
			note: "Please hurry.",
			changes: [
				{
					item: "tin",
					remark: "Give a valid TIN",
					requested: true,
					changed: true,
					before: "093-201-512",
				},
				{ item: "address", requested: true, changed: false },
				{ item: "bir-registration", remark: "Blurry", requested: true, changed: true },
			],
		})
		expect(ApplicantApplicationSchema.shape.revision.safeParse(revision).success).toBe(true)
	})

	it("also lists changes nobody asked for, after the requested items", () => {
		const { changes } = buildApplicantRevision(
			{ reviewNote: null, corrections: [{ item: "representative-id" }] },
			before,
			{ details: { tin: "093-201-512", address: "New address" }, documents: before.documents }
		)
		expect(changes).toEqual([
			{ item: "representative-id", requested: true, changed: false },
			{ item: "address", requested: false, changed: true, before: "Old address" },
			{ item: "categories", requested: false, changed: true, before: "A, B" },
		])
	})

	it("does not claim an outcome when the earlier values were not kept", () => {
		const { changes } = buildApplicantRevision(
			{ reviewNote: null, corrections: [{ item: "tin" }] },
			undefined,
			before
		)
		expect(changes).toEqual([{ item: "tin", requested: true }])
	})
})

describe("a full correction round", () => {
	const userId = "62c93831-3dfb-4adc-a7bc-0415ca40fa58"

	it("keeps the earlier values private, then reports the changes and replaces them next time", async () => {
		const details = {
			legalName: "Example Co",
			tin: "093-201-512",
			rdo: "44",
			address: "Example address",
			contactName: "Example Contact",
			phone: "09000000000",
			taxpayerSize: "Small",
		}
		let payload: Record<string, unknown> = {
			status: "submitted",
			version: 1,
			details,
			documents: [
				file("fea5a747-f47c-4c31-b363-eb739ad32842", "bir-registration"),
				file("0d5a1c53-7a38-4df0-9b1a-0b1a1ccf5e0e", "representative-id"),
			],
			reviewNote: null,
			submittedAt: "2026-12-15T05:00:00.000Z",
		}
		const tx = {
			insert: () => ({ values: async () => undefined }),
			update: () => ({
				set: (value: { payload: unknown }) => ({
					where: async () => void (payload = JSON.parse(JSON.stringify(value.payload))),
				}),
			}),
			select: () => ({
				from: () => ({
					innerJoin: () => ({
						where: () => ({
							limit: () => {
								const rows = [
									{
										userId,
										email: "owner@example.test",
										name: "Applicant",
										companyId: null,
										isSuspended: false,
										lockedAt: null,
										mustChangePassword: false,
										updatedAt: new Date("2026-12-15T05:00:00Z"),
										payload,
									},
								]
								return Object.assign(Promise.resolve(rows), { for: async () => rows })
							},
						}),
					}),
				}),
			}),
		}
		jest.mocked(createDBClient).mockReturnValue({
			...tx,
			transaction: (work: (transaction: typeof tx) => unknown) => work(tx),
		} as unknown as ReturnType<typeof createDBClient>)
		jest
			.mocked(assertOnboardingAdministrator)
			.mockResolvedValue({ id: "reviewer", name: "Reviewer" } as Awaited<
				ReturnType<typeof assertOnboardingAdministrator>
			>)
		const service = new ApplicantOnboardingService({} as S3Service)
		const request = { userId, decision: "request_changes" as const }

		const asked = await service.decide("reviewer", {
			...request,
			version: 1,
			corrections: [{ item: "tin", remark: "Give a valid TIN" }],
		})
		expect(asked).not.toHaveProperty("beforeCorrections")
		expect(await service.current(userId)).not.toHaveProperty("beforeCorrections")

		await service.save(userId, 2, { ...details, tin: "093-201-511" })
		await service.submit(userId, 3, true)
		expect(payload).not.toHaveProperty("beforeCorrections")
		const review = await service.getReview("reviewer", userId)
		expect(review.details.tin).toBe("093-201-511")
		expect(review.revision?.changes).toEqual([
			{
				item: "tin",
				remark: "Give a valid TIN",
				requested: true,
				changed: true,
				before: "093-201-512",
			},
		])

		const again = await service.decide("reviewer", { ...request, version: 4, note: "Call us." })
		expect(again).not.toHaveProperty("revision")
		await service.submit(userId, 5, true)
		const second = await service.getReview("reviewer", userId)
		expect(second.revision).toEqual({ note: "Call us.", changes: [] })
	})
})
