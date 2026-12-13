import { accounts, users, verifications } from "@repo/db/schema"

import { requireCurrentActor } from "@/common/security/actor-policy"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({ APPLICANT_ONBOARDING_PATH: "/onboarding" }))
jest.mock("@/common/security/actor-policy", () => ({
	assertManagedCompanyUser: jest.fn(),
	requireCurrentActor: jest.fn(),
}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const reviewer = {
	id: "510d591d-e694-457f-823f-09d7336e7119",
	email: "google-reviewer@example.test",
	emailVerified: true,
	companyId: null,
	restrictedRedirectPath: "/onboarding",
	isSuspended: false,
}
const environment = process.env

beforeEach(() => {
	process.env = {
		...environment,
		ONBOARDING_ADMIN_USER_IDS: reviewer.id,
		ONBOARDING_GOOGLE_REVIEWER_IDENTITY: `${reviewer.id}:${reviewer.email}`,
	}
	jest.clearAllMocks()
})

afterEach(() => {
	process.env = environment
})

function fixture() {
	const read = jest.fn((table: unknown) => {
		if (table === accounts) throw new Error("Reached the credential lookup for the Google reviewer")
		return table === users ? [reviewer] : []
	})
	const sendForgotPasswordLinkEmail = jest.fn()
	const insert = jest.fn(() => ({ values: async () => undefined }))
	const tx = {
		execute: jest.fn(),
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({ limit: async () => read(table), for: async () => read(table) }),
			}),
		}),
		insert,
		delete: () => ({ where: async () => undefined }),
	}
	const service = Object.assign(Object.create(UsersService.prototype) as UsersService, {
		db: { ...tx, transaction: async (operation: (client: typeof tx) => unknown) => operation(tx) },
		emailService: { sendForgotPasswordLinkEmail },
		consumeResetBudget: jest.fn().mockResolvedValue({ allowed: true }),
		findOne: jest.fn().mockResolvedValue({
			...reviewer,
			restrictedRedirectPath: "/dashboard",
			onboardingRequired: true,
		}),
	})
	return { service, read, insert, sendForgotPasswordLinkEmail }
}

it("does not send password recovery links or accept previously issued links", async () => {
	const { service, read, insert, sendForgotPasswordLinkEmail } = fixture()
	await expect(service.requestForgotPassword(reviewer.email)).resolves.toHaveProperty("message")
	await expect(
		service.completeForgotPassword(reviewer.email, "a".repeat(64), "Valid-reset-123!")
	).rejects.toThrow("Invalid or expired reset link")

	expect(insert).not.toHaveBeenCalled()
	expect(read).not.toHaveBeenCalledWith(verifications)
	expect(sendForgotPasswordLinkEmail).not.toHaveBeenCalled()
})

it("does not let a platform administrator add a password to the Google reviewer", async () => {
	const { service, read, insert } = fixture()
	const platformId = "admin"
	jest.mocked(requireCurrentActor).mockResolvedValue({
		id: platformId,
	} as Awaited<ReturnType<typeof requireCurrentActor>>)

	await expect(
		service.resetPassword(reviewer.id, "Valid-reset-123!", { actorId: platformId })
	).rejects.toMatchObject({ status: 403 })
	expect(read).not.toHaveBeenCalled()
	expect(insert).not.toHaveBeenCalled()
})

it("preserves email recovery for verified applicants without the designation", async () => {
	delete process.env.ONBOARDING_GOOGLE_REVIEWER_IDENTITY
	const { service, insert, sendForgotPasswordLinkEmail } = fixture()

	await service.requestForgotPassword(reviewer.email)

	expect(insert).toHaveBeenCalledWith(verifications)
	expect(sendForgotPasswordLinkEmail).toHaveBeenCalledTimes(1)
})
