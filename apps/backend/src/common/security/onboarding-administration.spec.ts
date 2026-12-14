import { assertPlatformAdministrator, requireCurrentActor, type CurrentActor } from "./actor-policy"
import { assertOnboardingAdministrator } from "./onboarding-administration"

jest.mock("./actor-policy", () => ({
	assertPlatformAdministrator: jest.fn(),
	requireCurrentActor: jest.fn(),
}))

const actor: CurrentActor = {
	id: "0495340d-403a-4a66-9899-1a4ed270fed2",
	name: "Reviewer",
	email: "reviewer@example.test",
	companyId: null,
	role: "accountant",
	isAdmin: false,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
}
const originalEnvironment = process.env

beforeEach(() => {
	process.env = { ...originalEnvironment }
	delete process.env.ONBOARDING_ADMIN_USER_IDS
	jest.clearAllMocks()
	jest.mocked(requireCurrentActor).mockResolvedValue(actor)
	jest.mocked(assertPlatformAdministrator).mockResolvedValue(actor)
})

afterEach(() => {
	process.env = originalEnvironment
})

it("keeps existing platform verification when the reviewer allowlist is absent", async () => {
	await expect(assertOnboardingAdministrator(actor.id)).resolves.toEqual(actor)
	expect(assertPlatformAdministrator).toHaveBeenCalledWith(actor.id)
	expect(requireCurrentActor).not.toHaveBeenCalled()
})

it("uses only the explicit user allowlist when configured", async () => {
	process.env.ONBOARDING_ADMIN_USER_IDS = ""
	await expect(assertOnboardingAdministrator(actor.id)).rejects.toMatchObject({ status: 403 })
	process.env.ONBOARDING_ADMIN_USER_IDS = actor.id
	await expect(assertOnboardingAdministrator(actor.id)).resolves.toEqual(actor)
	expect(assertPlatformAdministrator).not.toHaveBeenCalled()
	expect(requireCurrentActor).toHaveBeenCalledWith(actor.id)
})

it("does not grant reviewer authority to an applicant even with an explicit user ID", async () => {
	process.env.ONBOARDING_ADMIN_USER_IDS = actor.id
	jest.mocked(requireCurrentActor).mockResolvedValueOnce({ ...actor, onboardingRequired: true })
	await expect(assertOnboardingAdministrator(actor.id)).rejects.toMatchObject({ status: 403 })
})
