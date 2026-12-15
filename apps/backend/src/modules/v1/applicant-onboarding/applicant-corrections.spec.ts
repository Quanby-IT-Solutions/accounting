import { createDBClient } from "@repo/db/client"

import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import type { S3Service } from "../../s3/s3.service"
import type { EmailService } from "../users/email.service"
import { buildApplicationCorrectionsEmailTemplate } from "../users/email/templates/application-corrections-email.template"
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
const corrections = [
	{ item: "tin" as const, remark: "Doesn't match your Form 2303." },
	{ item: "bir-registration" as const },
]
const details = {
	legalName: "Example Co",
	tin: "123-456-789",
	rdo: "44",
	address: "Example address",
	contactName: "Example Contact",
	phone: "09000000000",
	taxpayerSize: "small",
}

function row(payload: Record<string, unknown>) {
	const file = { name: "file.jpg", size: 4, mimeType: "image/jpeg" }
	return {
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
			details,
			documents: [
				{ ...file, id: "fea5a747-f47c-4c31-b363-eb739ad32842", kind: "bir-registration" },
				{ ...file, id: "0d5a1c53-7a38-4df0-9b1a-0b1a1ccf5e0e", kind: "representative-id" },
			],
			reviewNote: null,
			submittedAt: now.toISOString(),
			...payload,
		},
	}
}

function fixture(payload: Record<string, unknown> = {}) {
	const saved: Record<string, unknown>[] = []
	const audited: Record<string, unknown>[] = []
	const tx = {
		insert: () => ({ values: async (value: Record<string, unknown>) => void audited.push(value) }),
		update: () => ({
			set: (value: { payload: Record<string, unknown> }) => ({
				where: async () => void saved.push(value.payload),
			}),
		}),
	}
	jest.mocked(createDBClient).mockReturnValue({
		...tx,
		transaction: (operation: (transaction: typeof tx) => unknown) => operation(tx),
	} as unknown as ReturnType<typeof createDBClient>)
	jest
		.mocked(assertOnboardingAdministrator)
		.mockResolvedValue({ id: reviewerId, name: "Reviewer" } as Awaited<
			ReturnType<typeof assertOnboardingAdministrator>
		>)
	const send = jest.fn(async (..._args: [string, string]) => {
		expect(saved).toHaveLength(1)
		return { success: true }
	})
	const service = new ApplicantOnboardingService(
		{} as S3Service,
		{ sendApplicationCorrectionsEmail: send } as unknown as EmailService
	)
	jest
		.spyOn(service as unknown as { find(): Promise<unknown> }, "find")
		.mockResolvedValue(row(payload))
	return { service, saved, audited, send }
}

describe("corrections for specific items", () => {
	const request = { userId, version: 3, decision: "request_changes" as const }

	it("saves the chosen items with their remarks, without needing a general comment", async () => {
		const { service, saved, audited } = fixture()
		await expect(service.decide(reviewerId, { ...request, corrections })).resolves.toMatchObject({
			status: "changes_requested",
			reviewNote: null,
			corrections,
		})
		expect(saved[0]).toMatchObject({ corrections })
		expect(JSON.stringify(audited[0])).toContain("bir-registration")
		expect(JSON.stringify(audited[0])).not.toContain("Form 2303")
	})

	it("emails the applicant the items and remarks, and keeps the request if that fails", async () => {
		const { service, send } = fixture()
		await service.decide(reviewerId, { ...request, corrections, note: "Please hurry." })
		expect(send).toHaveBeenCalledTimes(1)
		const [to, html] = send.mock.calls[0]!
		expect(to).toBe("owner@example.test")
		expect(html).toContain("BIR Certificate of Registration (BIR Form 2303)")
		expect(html).toContain("match your Form 2303.")
		expect(html).toContain("Please hurry.")
		expect(html).not.toContain(details.tin)

		const broken = fixture()
		broken.send.mockRejectedValue(new Error("mail server down"))
		await expect(
			broken.service.decide(reviewerId, { ...request, corrections })
		).resolves.toMatchObject({ status: "changes_requested" })
	})

	it("escapes the remarks and links to the application", () => {
		const html = buildApplicationCorrectionsEmailTemplate({
			name: "<b>Ann</b>",
			businessName: "A & B",
			corrections: [{ item: "tin", remark: "<script>x</script>" }],
			note: "<img src=x>\nSecond line",
			frontendUrl: "https://example.test/",
		})
		expect(html).not.toMatch(/<b>Ann|<script>x|<img src=x>/)
		expect(html).toContain("&lt;script&gt;x")
		expect(html).toContain("<br>Second line")
		expect(html).toContain('href="https://example.test/onboarding"')
	})

	it("still accepts a general comment alone, and refuses a request that says nothing", async () => {
		const { service } = fixture()
		const result = await service.decide(reviewerId, { ...request, note: "Call us." })
		expect(result).not.toHaveProperty("corrections")
		await expect(service.decide(reviewerId, { ...request, corrections: [] })).rejects.toMatchObject(
			{ status: 400 }
		)
	})

	it("shows the items to the applicant and clears them when they submit again", async () => {
		const { service, saved } = fixture({ status: "changes_requested", corrections })
		await expect(service.current(userId)).resolves.toMatchObject({ corrections })
		const submitted = await service.submit(userId, 3, true)
		expect(submitted).not.toHaveProperty("corrections")
		expect(JSON.parse(JSON.stringify(saved[0]))).not.toHaveProperty("corrections")
	})
})
