import { getAuth } from "@repo/auth"
import {
	accounts,
	gamPageCollections,
	passwordHistory,
	securityEvents,
	userPageAccess,
	users,
	verifications,
} from "@repo/db/schema"

import { UsersService } from "./users.service"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () =>
	Object.fromEntries(
		[
			"users",
			"accounts",
			"gamPageCollections",
			"passwordHistory",
			"securityEvents",
			"userPageAccess",
			"verifications",
		].map(name => [name, { name, id: "id", email: "email", userId: "userId" }])
	)
)
jest.mock("@repo/contracts", () => ({
	APPLICANT_ONBOARDING_PATH: "/onboarding",
	APPLICANT_ONBOARDING_COLLECTION: "applicant-onboarding-v1",
	initialApplicantApplication: {
		status: "draft",
		version: 0,
		details: {},
		documents: [],
		reviewNote: null,
		submittedAt: null,
	},
	DASHBOARD_ROUTE: "/dashboard",
	CORE_APP_ROUTE_PATHS: ["/dashboard"],
}))
jest.mock("@/common/security/password-breach-check", () => ({
	assertPasswordNotBreached: jest.fn().mockResolvedValue(undefined),
}))
jest.mock("@/common/security/actor-policy", () => ({}))
jest.mock("../security-events/security-events.service", () => ({ SecurityEventsService: class {} }))
jest.mock("./email.service", () => ({ EmailService: class {} }))

const registration = {
	name: " Example Owner ",
	email: " OWNER@example.test ",
	password: "Example-password-only-123",
}

function fixture() {
	const rows = new Map<unknown, Record<string, unknown>[]>()
	const recorded = (table: unknown) => rows.get(table) ?? []
	const sendApplicantVerificationCode = jest.fn().mockResolvedValue({ success: true })
	const verify = jest.fn(
		async ({ hash, password }: { hash: string; password: string }) =>
			hash === "canonical-hash" && password === registration.password
	)
	jest.mocked(getAuth).mockReturnValue({
		$context: Promise.resolve({
			secret: "isolated-applicant-hmac-secret",
			password: { verify, hash: jest.fn().mockResolvedValue("canonical-hash") },
		}),
	} as unknown as ReturnType<typeof getAuth>)
	const transaction = {
		execute: jest.fn(),
		select: () => ({
			from: (table: unknown) => ({
				where: () => {
					const limit = async () => recorded(table)
					return { limit, for: async () => recorded(table) }
				},
			}),
		}),
		insert: (table: unknown) => ({
			values: async (value: Record<string, unknown>) =>
				rows.set(table, [...recorded(table), value]),
		}),
		delete: (table: unknown) => ({ where: async () => rows.delete(table) }),
		update: (table: unknown) => ({
			set: (values: Record<string, unknown>) => ({
				where: async () =>
					rows.set(
						table,
						recorded(table).map(row => ({ ...row, ...values }))
					),
			}),
		}),
	}
	const service = Object.assign(Object.create(UsersService.prototype) as UsersService, {
		db: { transaction: async (fn: (tx: typeof transaction) => unknown) => fn(transaction) },
		emailService: { sendApplicantVerificationCode },
		consumeResetBudget: jest.fn().mockResolvedValue({ allowed: true }),
	})
	return { service, recorded, verify, sendApplicantVerificationCode }
}

it("creates a verification-gated applicant without company authority or workspace grants", async () => {
	const f = fixture()
	const result = await f.service.registerApplicant(registration, "test-ip")

	expect(result).toEqual({
		id: expect.any(String),
		email: "owner@example.test",
		verificationRequired: true,
	})
	expect(f.recorded(users)[0]).toMatchObject({
		id: result.id,
		role: "accountant",
		isAdmin: false,
		companyId: null,
		emailVerified: false,
		restrictedRedirectPath: "/onboarding",
	})
	expect(f.recorded(userPageAccess)).toEqual([])
	expect(f.recorded(accounts)[0]).toMatchObject({ userId: result.id, password: "canonical-hash" })
	expect(f.recorded(passwordHistory)[0]).toMatchObject({ userId: result.id })
	expect(f.recorded(gamPageCollections)[0]).toMatchObject({
		moduleKey: "applicant-onboarding-v1",
		collectionKey: result.id,
		payload: { status: "draft", version: 0, documents: [] },
	})
	expect(f.recorded(securityEvents)[0]).toMatchObject({ userId: result.id })
	const code = f.sendApplicantVerificationCode.mock.calls[0]?.[1]
	expect(code).toMatch(/^\d{6}$/)
	expect(f.recorded(verifications)[0]?.value).toMatch(/^[0-9a-f]{64}$/)
	expect(f.recorded(verifications)[0]?.value).not.toBe(code)
})

it("requires the email code and the signup password and consumes the code after use", async () => {
	const f = fixture()
	const { email } = await f.service.registerApplicant(registration, "test-ip")
	const code = f.sendApplicantVerificationCode.mock.calls[0]?.[1] as string

	await expect(f.service.verifyApplicantEmail({ email, password: "wrong", code })).rejects.toThrow(
		"Invalid or expired verification code or password"
	)
	expect(f.recorded(users)[0]?.emailVerified).toBe(false)

	await expect(
		f.service.verifyApplicantEmail({ email, password: registration.password, code })
	).resolves.toEqual({ verified: true })
	expect(f.recorded(users)[0]?.emailVerified).toBe(true)
	expect(f.recorded(users)[0]?.restrictedRedirectPath).toBe("/onboarding")
	expect(f.recorded(verifications)).toEqual([])
	await expect(
		f.service.verifyApplicantEmail({ email, password: registration.password, code })
	).rejects.toThrow("Invalid or expired verification code or password")
})

it("rejects an expired email code even with the right signup password", async () => {
	const f = fixture()
	const { email } = await f.service.registerApplicant(registration, "test-ip")
	const code = f.sendApplicantVerificationCode.mock.calls[0]?.[1] as string
	f.recorded(verifications)[0]!.expiresAt = new Date(Date.now() - 1)

	await expect(
		f.service.verifyApplicantEmail({ email, password: registration.password, code })
	).rejects.toThrow("Invalid or expired verification code or password")
	expect(f.recorded(users)[0]?.emailVerified).toBe(false)
	expect(f.verify).not.toHaveBeenCalled()
})
