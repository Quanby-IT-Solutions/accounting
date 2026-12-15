import { ConflictException } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import type { S3Service } from "../../s3/s3.service"
import type { EmailService } from "../users/email.service"
import { buildApplicationApprovedEmailTemplate } from "../users/email/templates/application-approved-email.template"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/onboarding-administration", () => ({
	assertOnboardingAdministrator: jest.fn(),
}))
jest.mock("../../s3/s3.service", () => ({ S3Service: class {} }))

const userId = "62c93831-3dfb-4adc-a7bc-0415ca40fa58"
const reviewerId = "d73b1038-5c47-4411-b160-cc5eef4b21d9"
const now = new Date("2026-12-12T05:00:00Z")

function fixture(commitFails = false) {
	const order: string[] = []
	const write = async () => undefined
	const tx = {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
		execute: async () => [],
		insert: () => ({ values: () => ({ onConflictDoNothing: write }) }),
		update: () => ({ set: () => ({ where: write }) }),
	}
	jest.mocked(createDBClient).mockReturnValue({
		...tx,
		transaction: async (operation: (transaction: typeof tx) => Promise<unknown>) => {
			const result = await operation(tx)
			if (commitFails) throw new Error("commit failed")
			order.push("committed")
			return result
		},
	} as unknown as ReturnType<typeof createDBClient>)
	const send = jest.fn(async (..._args: [string, string]) => {
		order.push("emailed")
		return { success: true }
	})
	const service = new ApplicantOnboardingService(
		{} as S3Service,
		{ sendApplicationApprovedEmail: send } as unknown as EmailService
	)
	const document = { name: "file.jpg", size: 4, mimeType: "image/jpeg" }
	jest.spyOn(service as unknown as { find(): Promise<unknown> }, "find").mockResolvedValue({
		userId,
		email: "owner@example.test",
		name: "Applicant",
		companyId: null,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
		updatedAt: now,
		payload: {
			status: "submitted",
			version: 3,
			details: {
				legalName: "Example Co",
				tin: "123-456-789",
				rdo: "44",
				address: "Example address",
				contactName: "Example Contact",
				phone: "09000000000",
				taxpayerSize: "small",
				system: "other",
			},
			documents: [
				{ ...document, id: "fea5a747-f47c-4c31-b363-eb739ad32842", kind: "bir-registration" },
				{ ...document, id: "190a8336-2fd0-4d2d-bea8-4e9c14c4e38d", kind: "representative-id" },
			],
			reviewNote: null,
			submittedAt: now.toISOString(),
			consentedAt: now.toISOString(),
		},
	})
	return { service, send, order }
}

describe("applicant approval email", () => {
	beforeEach(() => {
		jest
			.mocked(assertOnboardingAdministrator)
			.mockResolvedValue({ id: reviewerId, name: "Reviewer" } as Awaited<
				ReturnType<typeof assertOnboardingAdministrator>
			>)
	})

	it("emails the applicant once, after the approval is committed", async () => {
		const { service, send, order } = fixture()
		await service.decide(reviewerId, { userId, version: 3, decision: "approve" })
		expect(send.mock.calls).toEqual([["owner@example.test", expect.stringContaining("Example Co")]])
		expect(order).toEqual(["committed", "emailed"])
	})

	it("keeps the approval when the email fails", async () => {
		const { service, send } = fixture()
		send.mockRejectedValue(new Error("mail server down"))
		await expect(
			service.decide(reviewerId, { userId, version: 3, decision: "approve" })
		).resolves.toMatchObject({ status: "approved" })
	})

	it("sends no approval email for corrections, a refused decision or a failed commit", async () => {
		const changes = fixture()
		await changes.service.decide(reviewerId, {
			userId,
			version: 3,
			decision: "request_changes",
			note: "Upload a clearer ID",
		})
		await expect(
			changes.service.decide(reviewerId, { userId, version: 2, decision: "approve" })
		).rejects.toThrow(ConflictException)
		expect(changes.send).not.toHaveBeenCalled()

		const failed = fixture(true)
		await expect(
			failed.service.decide(reviewerId, { userId, version: 3, decision: "approve" })
		).rejects.toThrow("commit failed")
		expect(failed.send).not.toHaveBeenCalled()
	})

	it("escapes applicant text and links to the workspace", () => {
		const html = buildApplicationApprovedEmailTemplate({
			name: "<b>Ann</b>",
			businessName: "A & B <script>",
			frontendUrl: "https://example.test/",
		})
		expect(html).toContain("&lt;b&gt;Ann&lt;/b&gt;")
		expect(html).toContain("A &amp; B &lt;script&gt;")
		expect(html).toContain('href="https://example.test/dashboard"')
	})
})
