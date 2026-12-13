import { getAuth } from "@repo/auth"
import { accounts, gamPageCollections, userPageAccess, users, verifications } from "@repo/db/schema"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () => ({
	APPLICANT_ONBOARDING_PATH: "/onboarding",
	APPLICANT_ONBOARDING_COLLECTION: "applicant-onboarding-v1",
	initialApplicantApplication: { status: "draft", version: 0, documents: [] },
}))
jest.mock("@/common/security/password-breach-check", () => ({
	assertPasswordNotBreached: jest.fn().mockResolvedValue(undefined),
}))
jest.mock("@/common/security/actor-policy", () => ({}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const applicantEmail = "applicant@example.test"
const signup = { name: "Example Applicant", email: applicantEmail, password: "Valid-apply-123!" }
const user = { id: "applicant", email: applicantEmail, emailVerified: false, isSuspended: false }

type FixtureUser = typeof user & { restrictedRedirectPath: string }

function fixture(existingUser?: FixtureUser, hasApplication = false) {
	const writes = new Map<unknown, unknown[]>()
	const sendForgotPasswordLinkEmail = jest.fn()
	const read = jest.fn((table: unknown): unknown[] => {
		if (table === users) return existingUser ? [existingUser] : []
		if (table === gamPageCollections) return hasApplication ? [{ collectionKey: user.id }] : []
		throw new Error("A blocked recovery must stop before reading tokens or credentials")
	})
	const tx = {
		execute: jest.fn(),
		select: () => ({
			from: (table: unknown) => ({
				where: () => ({ limit: async () => read(table), for: async () => read(table) }),
			}),
		}),
		delete: () => ({ where: async () => undefined }),
		insert: (table: unknown) => ({
			values: async (row: unknown) => writes.set(table, [...(writes.get(table) ?? []), row]),
		}),
	}
	jest.mocked(getAuth).mockReturnValue({
		$context: Promise.resolve({ password: { hash: async () => "canonical-hash" } }),
	} as unknown as ReturnType<typeof getAuth>)
	const service = Object.assign(Object.create(UsersService.prototype) as UsersService, {
		db: { ...tx, transaction: async (operation: (client: typeof tx) => unknown) => operation(tx) },
		emailService: { sendForgotPasswordLinkEmail },
		consumeResetBudget: jest.fn().mockResolvedValue({ allowed: true }),
	})
	return { service, writes, read, sendForgotPasswordLinkEmail }
}

it("creates a restricted applicant credential and draft without issuing a verification code", async () => {
	const { service, writes } = fixture()
	const result = await service.registerApplicant(signup)

	expect(result).toEqual({ id: expect.any(String), email: applicantEmail })
	expect(writes.get(users)?.[0]).toMatchObject({
		id: result.id,
		emailVerified: false,
		companyId: null,
		isAdmin: false,
		restrictedRedirectPath: "/onboarding",
	})
	expect(writes.get(accounts)?.[0]).toMatchObject({
		userId: result.id,
		providerId: "credential",
		password: "canonical-hash",
	})
	expect(writes.get(gamPageCollections)?.[0]).toMatchObject({
		collectionKey: result.id,
		payload: { status: "draft" },
	})
	expect(writes.has(userPageAccess)).toBe(false)
	expect(writes.has(verifications)).toBe(false)
})

it.each([
	{ route: "/onboarding", hasApplication: false },
	{ route: "/dashboard", hasApplication: true },
])("blocks email-only password recovery for unverified applicants on $route", async input => {
	const { service, writes, read, sendForgotPasswordLinkEmail } = fixture(
		{ ...user, restrictedRedirectPath: input.route },
		input.hasApplication
	)

	await expect(service.requestForgotPassword(applicantEmail)).resolves.toEqual({
		message: expect.any(String),
	})
	await expect(
		service.completeForgotPassword(applicantEmail, "a".repeat(64), signup.password)
	).rejects.toThrow("Invalid or expired reset link")
	expect(read).not.toHaveBeenCalledWith(verifications)
	expect(writes.size).toBe(0)
	expect(sendForgotPasswordLinkEmail).not.toHaveBeenCalled()
})

it.each([
	{ route: "/onboarding", verified: true, hasApplication: true },
	{ route: "/dashboard", verified: false, hasApplication: false },
])("preserves email reset for verified applicants and legacy staff on $route", async input => {
	const { service, writes, sendForgotPasswordLinkEmail } = fixture(
		{ ...user, emailVerified: input.verified, restrictedRedirectPath: input.route },
		input.hasApplication
	)

	await service.requestForgotPassword(applicantEmail)
	expect(writes.get(verifications)).toHaveLength(1)
	expect(sendForgotPasswordLinkEmail).toHaveBeenCalledTimes(1)
})
