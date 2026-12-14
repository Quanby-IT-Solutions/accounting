import { createDBClient } from "@repo/db/client"
import { gamPageCollections, users } from "@repo/db/schema"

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

const userId = "62c93831-3dfb-4adc-a7bc-0415ca40fa58"
const identity = {
	userId,
	email: "applicant@example.test",
	name: "Applicant",
	restrictedRedirectPath: "/onboarding",
	role: "accountant",
	isAdmin: false,
	companyId: null,
	isSuspended: false,
	lockedAt: null as Date | null,
	mustChangePassword: false,
}

function fixture(user: typeof identity, concurrentDraft = false) {
	const updatedAt = new Date("2026-12-12T05:00:00Z")
	let saved: unknown[] = []
	const onConflictDoNothing = jest.fn((_: object, values: { payload: { status: string } }) => {
		const payload = concurrentDraft
			? { ...values.payload, version: 2, details: { legalName: "Concurrent company" } }
			: values.payload
		saved = [{ ...user, updatedAt, payload }]
	})
	const insert = jest.fn(table => ({
		values: (values: { payload: { status: string } }) => ({
			onConflictDoNothing: (options: object) => onConflictDoNothing(options, values),
		}),
	}))
	const query = {
		select: () => ({
			from: (table: unknown) =>
				table === users
					? { where: () => ({ limit: () => ({ for: async () => [user] }) }) }
					: { innerJoin: () => ({ where: () => ({ limit: async () => saved }) }) },
		}),
		insert,
	}
	const db = {
		...query,
		transaction: async (operation: (tx: typeof query) => Promise<unknown>) => operation(query),
	}
	jest.mocked(createDBClient).mockReturnValue(db as unknown as ReturnType<typeof createDBClient>)
	const service = new ApplicantOnboardingService({} as S3Service)
	return { service, insert, onConflictDoNothing }
}

it("creates one initial draft on the first visit and reuses it", async () => {
	const { service, insert, onConflictDoNothing } = fixture(identity)
	const draft = await service.current(userId)
	expect(draft).toMatchObject({ userId, status: "draft", version: 0, documents: [] })
	await expect(service.current(userId)).resolves.toEqual(draft)
	expect(insert).toHaveBeenCalledTimes(1)
	expect(insert).toHaveBeenCalledWith(gamPageCollections)
	expect(onConflictDoNothing).toHaveBeenCalledWith(
		{ target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey] },
		expect.objectContaining({ collectionKey: userId, updatedBy: userId })
	)
})

it("returns the existing draft if another request populated it", async () => {
	const { service } = fixture(identity, true)
	await expect(service.current(userId)).resolves.toMatchObject({
		version: 2,
		details: { legalName: "Concurrent company" },
	})
})

it.each([
	{ ...identity, restrictedRedirectPath: "/dashboard" },
	{ ...identity, isAdmin: true },
	{ ...identity, isSuspended: true },
	{ ...identity, lockedAt: new Date() },
	{ ...identity, mustChangePassword: true },
])("does not initialize a draft for an ineligible account", async user => {
	const { service, insert } = fixture(user)
	await expect(service.current(userId)).resolves.toBeNull()
	expect(insert).not.toHaveBeenCalled()
})
